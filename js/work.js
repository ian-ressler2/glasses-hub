// Focus timer, to-do list and notes.
import { h, button, iconButton, setIcon, toast, keepAwake } from './ui.js';
import { icon } from './icons.js';
import { state, save, uid } from './store.js';

const TIMER_KEY = 'glasseshub.timer';
let timer;
try { timer = JSON.parse(localStorage.getItem(TIMER_KEY)); } catch { /* ignore */ }
timer ||= { phase: 'focus', end: 0, left: 0 };
const saveTimer = () => { try { localStorage.setItem(TIMER_KEY, JSON.stringify(timer)); } catch { /* ignore */ } };
const full = () => (timer.phase === 'focus' ? state.settings.focusMin : state.settings.breakMin) * 60000;
const remaining = () => (timer.end ? Math.max(0, timer.end - Date.now()) : timer.left || full());

let audio;
function chime() {
  if (!audio) return;
  [660, 880, 990].forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const at = audio.currentTime + i * 0.25;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.2, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.5);
  });
}

const NS = 'http://www.w3.org/2000/svg';
const LENGTH = 2 * Math.PI * 54;
const circle = (cls) => {
  const c = document.createElementNS(NS, 'circle');
  Object.entries({ cx: 60, cy: 60, r: 54, class: cls }).forEach(([k, v]) => c.setAttribute(k, v));
  return c;
};
const svg = document.createElementNS(NS, 'svg');
svg.setAttribute('viewBox', '0 0 120 120');
svg.setAttribute('aria-hidden', 'true');
const arc = circle('fill');
arc.style.strokeDasharray = LENGTH;
svg.append(circle('track'), arc);

const label = h('div', { class: 'eyebrow' });
const display = h('div', { class: 'big-time' });
const ring = h('div', { class: 'ring' }, svg, h('div', {}, display, label));
const startButton = iconButton('play', 'Start', () => {
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  if (timer.end) { timer.left = remaining(); timer.end = 0; }
  else { timer.end = Date.now() + remaining(); timer.left = 0; }
  saveTimer();
  tick();
}, { class: 'primary' }, true);

function setPhase(phase) { timer = { phase, end: 0, left: 0 }; saveTimer(); tick(); }

let shownRunning = null;
export function tick() {
  if (timer.end && remaining() === 0) {
    const next = timer.phase === 'focus' ? 'break' : 'focus';
    chime();
    toast(next === 'break' ? 'Focus session done. Take a break.' : 'Break over. Back to it.', 8000);
    timer = { phase: next, end: 0, left: 0 };
    saveTimer();
  }
  const s = Math.ceil(remaining() / 1000);
  display.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  label.textContent = timer.phase === 'focus' ? 'Focus' : 'Break';
  arc.style.strokeDashoffset = LENGTH * (1 - Math.min(1, remaining() / full()));
  const running = !!timer.end;
  if (running !== shownRunning) { shownRunning = running; setIcon(startButton, running ? 'pause' : 'play', running ? 'Pause' : 'Start'); }
  keepAwake('timer', running);
}
setInterval(tick, 500);

export function workView() {
  const presets = h('div', { class: 'seg', role: 'group', 'aria-label': 'Focus length' });
  const drawPresets = () => presets.replaceChildren(...[[15, 3], [25, 5], [50, 10]].map(([f, b]) => button(`${f} / ${b}`, () => {
    state.settings.focusMin = f; state.settings.breakMin = b; save(); setPhase('focus'); drawPresets(); minutes.forEach((m) => m.sync()); presets.querySelector('[aria-pressed="true"]').focus();
  }, { 'aria-pressed': String(state.settings.focusMin === f && state.settings.breakMin === b) })));

  const minutes = [['focusMin', 'Focus minutes'], ['breakMin', 'Break minutes']].map(([key, text]) => {
    const input = h('input', { type: 'number', min: 1, max: key === 'focusMin' ? 180 : 60, value: state.settings[key], onchange: (e) => { const v = Math.round(+e.target.value); if (v >= 1 && v <= +e.target.max) { state.settings[key] = v; save(); tick(); drawPresets(); } } });
    return { el: h('label', { class: 'setting grow' }, text, input), sync: () => { input.value = state.settings[key]; } };
  });
  drawPresets();

  const list = h('ul', { class: 'list' });
  const count = h('p', { class: 'muted' });
  const bar = h('i', {});
  function draw() {
    const done = state.todos.filter((t) => t.done).length;
    count.textContent = state.todos.length ? `${done} of ${state.todos.length} done` : 'Nothing on the list yet.';
    bar.style.width = state.todos.length ? `${(done / state.todos.length) * 100}%` : '0';
    list.replaceChildren(...state.todos.map((item, i) => h('li', {},
      h('button', { type: 'button', class: 'grow' + (item.done ? ' done' : ''), 'aria-pressed': 'false', onclick: () => { item.done = !item.done; save(); draw(); list.children[i]?.firstChild.focus(); } },
        h('span', { class: 'check' }, item.done && icon('check')), h('span', {}, item.text)),
      iconButton('close', `Delete ${item.text}`, () => {
        state.todos.splice(i, 1); save(); draw();
        toast('Task deleted', 5000, { label: 'Undo', run: () => { state.todos.splice(i, 0, item); save(); draw(); } });
      }, { class: 'ghost' }))));
  }
  draw();

  const entry = h('input', { class: 'grow', placeholder: 'Add a task', 'aria-label': 'New task', maxlength: 300, enterkeyhint: 'done' });
  const form = h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); const text = entry.value.trim(); if (!text) return; state.todos.push({ id: uid(), text, done: false }); entry.value = ''; save(); draw(); } }, entry, iconButton('plus', 'Add task', () => form.requestSubmit(), { class: 'primary' }));

  const saved = h('p', { class: 'muted' }, 'Saved on this device');

  shownRunning = null;
  tick();
  return h('div', {},
    h('div', { class: 'page-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Work mode'), h('h1', {}, 'Focus'))),
    h('div', { class: 'cols' },
      h('div', { class: 'card' }, ring,
        h('div', { class: 'row', style: 'justify-content:center' }, startButton, iconButton('reset', 'Reset', () => setPhase(timer.phase)), iconButton('next', 'Skip to next', () => setPhase(timer.phase === 'focus' ? 'break' : 'focus'))),
        h('div', { class: 'row', style: 'justify-content:center' }, presets),
        h('div', { class: 'row' }, minutes.map((m) => m.el))),
      h('div', { class: 'card' }, h('h3', {}, 'To-do'), form, h('div', { class: 'meter' }, bar), count, list,
        button('Clear done', () => { const before = state.todos; state.todos = before.filter((x) => !x.done); save(); draw(); if (before.length !== state.todos.length) toast('Cleared finished tasks', 5000, { label: 'Undo', run: () => { state.todos = before; save(); draw(); } }); }, { class: 'ghost' })),
      h('div', { class: 'card' }, h('h3', {}, 'Notes'),
        h('textarea', { 'aria-label': 'Notes', placeholder: 'Type here…', oninput: (e) => { state.notes = e.target.value; save(); } }, state.notes), saved)));
}
