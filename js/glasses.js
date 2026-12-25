// Tools for getting the best picture out of the glasses, plus the second-screen remote.
import { h, button, iconButton, toast } from './ui.js';
import { icon } from './icons.js';
import { isWindows, isIOS } from './store.js';

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('glasseshub') : null;
export const onRemote = (fn) => channel?.addEventListener('message', (e) => fn(e.data));
const send = (cmd) => channel?.postMessage(cmd);

// ---------- test patterns ----------
function pattern(draw) {
  const canvas = h('canvas');
  const box = h('div', { class: 'pattern', tabindex: '0', role: 'button', 'aria-label': 'Test pattern. Click or press Escape to close.' }, canvas);
  const paint = () => {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(box.clientWidth * ratio);
    canvas.height = Math.round(box.clientHeight * ratio);
    draw(canvas.getContext('2d'), canvas.width, canvas.height);
  };
  const close = () => { box.remove(); window.removeEventListener('resize', paint); if (document.fullscreenElement) document.exitFullscreen(); };
  box.addEventListener('click', close);
  box.close = close;
  document.body.append(box);
  window.addEventListener('resize', paint);
  box.focus();
  box.requestFullscreen?.().catch(() => {});
  paint();
}

const text = (g, s, x, y, size, color = '#fff') => { g.fillStyle = color; g.font = `600 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };

const edges = (g, w, hgt) => {
  [[0, '#ff453a'], [0.03, '#ffd60a'], [0.06, '#30d158'], [0.1, '#64d2ff']].forEach(([m, color], i) => {
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.strokeRect(w * m + 2, hgt * m + 2, w * (1 - 2 * m) - 4, hgt * (1 - 2 * m) - 4);
    text(g, `${m * 100}%`, w / 2, hgt / 2 + (i - 1.5) * hgt * 0.07, hgt * 0.045, color);
  });
  text(g, 'Set Edge margin to the outermost colour you can see on all four sides', w / 2, hgt * 0.75, Math.min(w, hgt) * 0.035);
};

const sharp = (g, w, hgt) => {
  const unit = Math.min(w, hgt);
  [10, 14, 18, 24, 32].forEach((size, i) => text(g, `The quick brown fox jumps over the lazy dog · ${size}px`, w / 2, hgt * (0.18 + i * 0.08), size * (window.devicePixelRatio || 1)));
  [1, 2, 3].forEach((lw, i) => { g.fillStyle = '#fff'; for (let x = 0; x < unit * 0.2; x += lw * 2) g.fillRect(w * (0.2 + i * 0.25) + x, hgt * 0.62, lw, unit * 0.16); });
  text(g, 'All corners should be sharp. If not, try another nose pad or reseat the glasses.', w / 2, hgt * 0.9, unit * 0.03);
  [[0.08, 0.08], [0.92, 0.08], [0.08, 0.92], [0.92, 0.92]].forEach(([x, y]) => text(g, 'Aa 123', w * x, hgt * y, unit * 0.03));
};

// Side-by-side: left half is one eye, right half the other. The offset creates depth.
const sbs = (g, w, hgt) => {
  const half = w / 2;
  [0, 1].forEach((eye) => {
    const ox = eye * half;
    const sign = eye === 0 ? 1 : -1;
    g.save();
    g.beginPath(); g.rect(ox, 0, half, hgt); g.clip();
    g.translate(ox, 0);
    g.scale(0.5, 1);
    g.strokeStyle = '#555'; g.lineWidth = 6; g.strokeRect(w * 0.08, hgt * 0.1, w * 0.84, hgt * 0.8);
    text(g, 'BACK', w / 2 - sign * w * 0.006, hgt * 0.3, hgt * 0.1, '#64d2ff');
    text(g, 'MIDDLE', w / 2, hgt * 0.5, hgt * 0.1);
    text(g, 'FRONT', w / 2 + sign * w * 0.012, hgt * 0.7, hgt * 0.1, '#ffd60a');
    g.restore();
  });
};

const solid = (color) => (g, w, hgt) => { g.fillStyle = color; g.fillRect(0, 0, w, hgt); };

// ---------- second screen (Windows/Chrome/Edge) ----------
async function sendToScreen() {
  if (!window.getScreenDetails) { toast('This browser cannot do that. Drag the window to the glasses and press F11.', 6000); return; }
  try {
    const details = await window.getScreenDetails();
    const others = details.screens.filter((s) => s !== details.currentScreen);
    if (!others.length) { toast('Only one screen found. Press Windows+P, choose Extend, then try again.', 6000); return; }
    const target = others.find((s) => !s.isPrimary) || others[0];
    await document.documentElement.requestFullscreen({ screen: target });
  } catch {
    toast('Allow window management when asked, then click the button again.', 6000);
  }
}

const GUIDES = {
  'Windows laptop': [
    'Plug into the USB-C / Thunderbolt port. Press Windows+P: Extend gives you a second screen, Duplicate mirrors.',
    'Settings → System → Display → select the glasses → Advanced display: choose the highest refresh rate (up to 120 Hz).',
    'Set the glasses to 1920 × 1080. For work, try 125% or 150% scale.',
    'In Settings → System → Sound, choose the glasses as output.',
    'In games, pick the glasses as the display and use fullscreen. Win+Shift+Arrow moves a window between screens.',
  ],
  iPad: [
    'Plug the glasses into the USB-C port.',
    'With windowing turned on, check Settings → Display & Brightness for the external display and drag a window onto it. Otherwise the iPad mirrors.',
    'A game controller paired to the iPad also steers this hub.',
  ],
  iPhone: [
    'Plug into the USB-C port and turn the phone sideways. The phone mirrors to the glasses.',
    'In video apps, go full screen so the picture fills the glasses.',
    'The glasses draw power from the phone, so charge up before long trips.',
  ],
  'The glasses': [
    'Head-tracking modes (Pinned, Steady, Follow) are set on the glasses. This app cannot read or change them.',
    'Pinned suits desk work, Follow suits walking around the menus, Steady suits travel.',
    'With a controller: D-pad moves, A selects, B goes back, X plays or pauses, Y searches, LB/RB switch mode.',
    'Keyboard: arrows move, Enter selects, Esc goes back, / searches, 1–4 switch mode, F is full screen.',
  ],
};
const thisDevice = () => (isWindows ? 'Windows laptop' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : isIOS ? 'iPad' : 'The glasses');

function guide() {
  let chosen = thisDevice();
  const tabs = h('div', { class: 'seg', role: 'group', 'aria-label': 'Device' });
  const steps = h('ol', { class: 'steps' });
  const draw = () => {
    tabs.replaceChildren(...Object.keys(GUIDES).map((name) => button(name, () => { chosen = name; draw(); tabs.querySelector('[aria-pressed="true"]').focus(); }, { 'aria-pressed': String(name === chosen) })));
    steps.replaceChildren(...GUIDES[chosen].map((line) => h('li', {}, line)));
  };
  draw();
  return h('div', { class: 'card' }, h('h3', {}, 'Get the best picture'), h('div', {}, tabs), steps);
}

const test = (label, mark, draw) => h('button', { type: 'button', onclick: () => pattern(draw) }, mark, h('span', {}, label));
const dot = (color) => h('span', { class: 'dot', style: `--c:${color}` });

export function glassesView() {
  const info = `This screen reports ${Math.round(screen.width * devicePixelRatio)} × ${Math.round(screen.height * devicePixelRatio)} pixels. Window: ${innerWidth} × ${innerHeight} at ${+devicePixelRatio.toFixed(2)}× scale.`;
  return h('div', {},
    h('div', { class: 'page-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Tune your display'), h('h1', {}, 'Glasses'))),
    h('div', { class: 'card' },
      h('h3', {}, 'Picture tests'),
      h('div', { class: 'tests' },
        test('Screen edges', icon('full'), edges), test('Sharpness', icon('search'), sharp), test('3D (side by side)', icon('glasses'), sbs),
        test('White', dot('#fff'), solid('#fff')), test('Black', dot('#000'), solid('#000')), test('Red', dot('#f00'), solid('#f00')), test('Green', dot('#0f0'), solid('#0f0')), test('Blue', dot('#00f'), solid('#00f'))),
      h('p', { class: 'muted' }, 'Click, tap or press Escape to close a test. For the 3D test, switch the glasses to their 3D mode: you should see one picture with FRONT floating closest.'),
      h('p', { class: 'muted' }, info)),
    h('div', { class: 'cols', style: 'margin-top:1rem' },
      !isIOS && h('div', { class: 'card' },
        h('h3', {}, 'Laptop as remote'),
        h('p', { class: 'muted' }, 'Set Windows to Extend (Windows+P). Open a remote window, keep it on the laptop, then send this window to the glasses.'),
        h('div', { class: 'row' },
          iconButton('remote', '1. Open remote', () => window.open('#remote', 'glasseshub-remote', 'popup,width=520,height=780'), {}, true),
          iconButton('screen', '2. Send to glasses', sendToScreen, { class: 'primary' }, true))),
      guide()));
}

export function remoteView() {
  const key = (glyph, cmd, label, cls = '') => h('button', { type: 'button', class: cls, onclick: () => send(cmd), 'aria-label': label }, icon(glyph), h('span', {}, label));
  return h('div', {},
    h('h1', { style: 'text-align:center' }, 'Remote'),
    h('p', { class: 'muted', style: 'text-align:center' }, 'Controls the other Glasses Hub window on this computer.'),
    h('div', { class: 'remote-pad' },
      key('reset', 'back', 'Back'), key('up', 'up', 'Up'), key('home', 'home', 'Home'),
      key('left', 'left', 'Left'), key('check', 'ok', 'OK', 'primary'), key('right', 'right', 'Right'),
      key('prev', 'modeprev', 'Mode −'), key('down', 'down', 'Down'), key('next', 'modenext', 'Mode +'),
      key('back10', 'rew', '−10s'), key('play', 'playpause', 'Play / Pause'), key('fwd30', 'ffw', '+30s'),
      key('down', 'dimmer', 'Dimmer'), key('photos', 'photos', 'Photos'), key('up', 'brighter', 'Brighter')),
    h('p', { class: 'muted', style: 'text-align:center' }, 'Picking files, starting full screen and opening desktop apps must be done with the mouse in the glasses window.'));
}
