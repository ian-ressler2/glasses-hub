// Tools for getting the best picture out of the glasses, plus the second-screen remote.
import { h, button, toast } from './ui.js';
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

const tips = (title, lines) => h('div', { class: 'card' }, h('h3', {}, title), h('ul', {}, lines.map((l) => h('li', {}, h('p', {}, l)))));

export function glassesView() {
  const info = `This screen reports ${Math.round(screen.width * devicePixelRatio)} × ${Math.round(screen.height * devicePixelRatio)} pixels. Window: ${innerWidth} × ${innerHeight} at ${devicePixelRatio}× scale.`;
  return h('section', {},
    h('h2', {}, 'Glasses'),
    h('div', { class: 'card' },
      h('h3', {}, 'Picture tests'),
      h('div', { class: 'row' },
        button('Screen edges', () => pattern(edges)), button('Sharpness', () => pattern(sharp)), button('3D test (SBS)', () => pattern(sbs)),
        button('White', () => pattern(solid('#fff'))), button('Black', () => pattern(solid('#000'))), button('Red', () => pattern(solid('#f00'))), button('Green', () => pattern(solid('#0f0'))), button('Blue', () => pattern(solid('#00f')))),
      h('p', { class: 'muted' }, 'Click, tap or press Escape to close a test. For the 3D test, switch the glasses to their 3D mode: you should see one picture with FRONT floating closest.'),
      h('p', { class: 'muted' }, info)),
    !isIOS && h('div', { class: 'card' },
      h('h3', {}, 'Laptop as remote'),
      h('p', {}, 'Set Windows to Extend (Windows+P). Open a remote window, keep it on the laptop, then send this window to the glasses.'),
      h('div', { class: 'row' }, button('1. Open remote', () => window.open('#remote', 'glasseshub-remote', 'popup,width=520,height=760')), button('2. Send to glasses', sendToScreen, { class: 'primary' }))),
    h('div', { class: 'cols' },
      tips('Windows laptop', [
        'Plug into the USB-C / Thunderbolt port. Press Windows+P: Extend gives you a second screen, Duplicate mirrors.',
        'Settings → System → Display → select the glasses → Advanced display: choose the highest refresh rate (up to 120 Hz).',
        'Set the glasses to 1920 × 1080. For work, try 125% or 150% scale.',
        'In Settings → System → Sound, choose the glasses as output.',
        'In games, pick the glasses as the display and use fullscreen. Win+Shift+Arrow moves a window between screens.',
      ]),
      tips('iPad', [
        'Plug the glasses into the USB-C port.',
        'On iPadOS with windowing turned on, check Settings → Display & Brightness for the external display and drag a window onto it. Otherwise the iPad mirrors.',
        'A game controller paired to the iPad also steers this hub.',
      ]),
      tips('iPhone', [
        'Plug into the USB-C port and turn the phone sideways. The phone mirrors to the glasses.',
        'In video apps, go full screen so the picture fills the glasses.',
        'The glasses draw power from the phone, so lower the phone’s own brightness on long trips.',
      ]),
      tips('On the glasses themselves', [
        'Head-tracking modes (Pinned, Steady, Follow) are set on the glasses. This app cannot read or change them.',
        'Pinned suits desk work, Follow suits walking around the menus, Steady suits travel.',
        isWindows ? 'An Xbox controller works here: D-pad moves, A selects, B goes back, LB/RB switch mode.' : 'Pair a controller: D-pad moves, A selects, B goes back, LB/RB switch mode.',
      ])));
}

export function remoteView() {
  const key = (label, cmd, aria) => button(label, () => send(cmd), { 'aria-label': aria || label });
  return h('section', {},
    h('h2', { style: 'text-align:center' }, 'Remote'),
    h('p', { class: 'muted', style: 'text-align:center' }, 'Controls the other Glasses Hub window on this computer.'),
    h('div', { class: 'remote-pad' },
      key('Back', 'back'), key('▲', 'up', 'Up'), key('Home', 'home'),
      key('◀', 'left', 'Left'), key('OK', 'ok'), key('▶', 'right', 'Right'),
      key('Mode −', 'modeprev'), key('▼', 'down', 'Down'), key('Mode +', 'modenext'),
      key('−10s', 'rew'), key('Play / Pause', 'playpause'), key('+30s', 'ffw'),
      key('Dimmer', 'dimmer'), key('Photos', 'photos'), key('Brighter', 'brighter')),
    h('p', { class: 'muted', style: 'text-align:center' }, 'Picking files, starting full screen and opening desktop apps must be done with the mouse in the glasses window.'));
}
