// Small shared helpers. Text is always added as text nodes, never as HTML.
import { icon } from './icons.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);

// Button with an icon, and optionally text beside it.
export const iconButton = (name, label, onclick, props = {}, showText = false) =>
  h('button', { type: 'button', onclick, 'aria-label': label, title: label, ...props, class: `${showText ? 'with-icon' : 'icon-btn'} ${props.class || ''}` },
    icon(name), showText && h('span', {}, label));

export function setIcon(btn, name, label) {
  btn.querySelector('svg').replaceWith(icon(name));
  btn.setAttribute('aria-label', label);
  btn.title = label;
  const text = btn.querySelector('span');
  if (text) text.textContent = label;
}

let toastTimer;
export function toast(message, ms = 3000, action) {
  const el = document.getElementById('toast');
  const hide = () => el.classList.remove('show');
  el.replaceChildren(h('span', {}, message), ...(action ? [button(action.label, () => { hide(); action.run(); }, { class: 'toast-action' })] : []));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? Math.max(ms, 6000) : ms);
}

// Modal sheet. Returns a close function.
export function sheet(title, content, { className = '' } = {}) {
  document.querySelector('dialog')?.remove();
  const opener = document.activeElement;
  const dialog = h('dialog', { class: `sheet ${className}`, 'aria-label': title });
  const close = () => { dialog.close(); dialog.remove(); opener?.isConnected && opener.focus(); };
  dialog.append(h('header', { class: 'sheet-head' }, h('h2', {}, title), iconButton('close', 'Close', close)), content);
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.shut = close;
  document.body.append(dialog);
  dialog.showModal();
  return close;
}

export function confirmSheet(title, message, yes, run) {
  let close;
  const ok = button(yes, () => { close(); run(); }, { class: 'primary' });
  close = sheet(title, h('div', {}, h('p', {}, message), h('div', { class: 'row end' }, button('Cancel', () => close()), ok)));
  ok.focus();
}

// Keeps the screen awake while something is playing or timing.
const reasons = new Set();
let lock = null;
async function syncLock() {
  try {
    if (reasons.size && !lock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock?.request('screen');
      lock?.addEventListener('release', () => { lock = null; });
    } else if (!reasons.size && lock) {
      await lock.release();
      lock = null;
    }
  } catch { /* not supported or refused */ }
}
export function keepAwake(reason, on) {
  if (on) reasons.add(reason); else reasons.delete(reason);
  syncLock();
}
export const isBusy = () => reasons.size > 0;
document.addEventListener('visibilitychange', syncLock);

export const clockText = (date, hour12) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12 });

// Arrow keys / gamepad: move focus to the nearest control in that direction.
export function moveFocus(dir) {
  const scope = document.querySelector('dialog[open]') || document.querySelector('.stage.full') || document;
  const items = [...scope.querySelectorAll('button, a[href], input:not([type="file"]), select, textarea, .stage')]
    .filter((el) => !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  const current = items.includes(document.activeElement) ? document.activeElement : null;
  if (!current) { (items.find((el) => el.closest('#view')) || items[0])?.focus(); return; }
  const a = current.getBoundingClientRect();
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'left' || dir === 'up' ? -1 : 1;
  // Stay in the scrolling area while it has something further on, even if it is off screen.
  const inView = items.filter((el) => el.closest('#view'));
  const best = (current.closest('#view') && nearest(inView, current, a, horizontal, sign)) || nearest(items, current, a, horizontal, sign);
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }
}

function nearest(items, current, a, horizontal, sign) {
  let best = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === current || el.contains(current)) continue;
    const b = el.getBoundingClientRect();
    const dx = (b.left + b.right - a.left - a.right) / 2;
    const dy = (b.top + b.bottom - a.top - a.bottom) / 2;
    const forward = (horizontal ? dx : dy) * sign;
    if (forward < 8) continue;
    // Gap between the two boxes on the other axis (0 when they overlap).
    const gap = horizontal ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    if (horizontal && gap > 0) continue;
    const score = horizontal ? forward + Math.abs(dy) * 0.3 : forward * 3 + gap + Math.abs(dx) * 0.3;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}
