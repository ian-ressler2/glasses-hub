// Notes, to-do list and focus timer.
import { h, button, toast, keepAwake } from './ui.js';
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

const label = h('div', { class: 'muted', style: 'text-align:center' });
const display = h('div', { class: 'big-time' });
const startButton = button('Start', () => {
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  if (timer.end) { timer.left = remaining(); timer.end = 0; }
  else { timer.end = Date.now() + remaining(); timer.left = 0; }
  saveTimer();
  tick();
}, { class: 'primary' });

function setPhase(phase) { timer = { phase, end: 0, left: 0 }; saveTimer(); tick(); }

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
  startButton.textContent = timer.end ? 'Pause' : 'Start';
  keepAwake('timer', !!timer.end);
}
setInterval(tick, 500);

export function workView() {
  const minutes = (key, text) => h('label', { class: 'field' }, text, h('input', { type: 'number', min: 1, max: 180, value: state.settings[key], onchange: (e) => { const v = Math.round(+e.target.value); if (v >= 1 && v <= 180) { state.settings[key] = v; save(); tick(); } } }));

  const list = h('ul', { class: 'list' });
  const draw = () => list.replaceChildren(...state.todos.map((item) => h('li', {},
    button((item.done ? '☑ ' : '☐ ') + item.text, () => { item.done = !item.done; save(); draw(); }, { class: 'grow' + (item.done ? ' done' : '') }),
    button('✕', () => { state.todos = state.todos.filter((x) => x !== item); save(); draw(); }, { 'aria-label': `Delete ${item.text}` }))));
  draw();

  const entry = h('input', { class: 'grow', placeholder: 'Add a task', 'aria-label': 'New task', maxlength: 300 });
  const form = h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); const text = entry.value.trim(); if (!text) return; state.todos.push({ id: uid(), text, done: false }); entry.value = ''; save(); draw(); } }, entry, h('button', { type: 'submit' }, 'Add'));

  tick();
  return h('section', { class: 'cols' },
    h('div', { class: 'card' }, h('h3', {}, 'Focus timer'), label, display,
      h('div', { class: 'row', style: 'justify-content:center' }, startButton, button('Reset', () => setPhase(timer.phase)), button('Switch', () => setPhase(timer.phase === 'focus' ? 'break' : 'focus'))),
      h('div', { class: 'cols' }, minutes('focusMin', 'Focus minutes'), minutes('breakMin', 'Break minutes'))),
    h('div', { class: 'card' }, h('h3', {}, 'To-do'), form, list,
      button('Clear done', () => { state.todos = state.todos.filter((x) => !x.done); save(); draw(); })),
    h('div', { class: 'card' }, h('h3', {}, 'Notes'),
      h('textarea', { 'aria-label': 'Notes', placeholder: 'Type here. Saved automatically on this device.', oninput: (e) => { state.notes = e.target.value; save(); } }, state.notes)));
}
