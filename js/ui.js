// Small shared helpers. Text is always added as text nodes, never as HTML.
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

let toastTimer;
export function toast(message, ms = 3000) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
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
  const scope = document.querySelector('.stage.full') || document;
  const items = [...scope.querySelectorAll('button, a[href], input:not([type="file"]), select, textarea')]
    .filter((el) => !el.disabled && el.getClientRects().length);
  const current = items.includes(document.activeElement) ? document.activeElement : null;
  if (!current) { (items.find((el) => el.closest('#view')) || items[0])?.focus(); return; }
  const a = current.getBoundingClientRect();
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'left' || dir === 'up' ? -1 : 1;
  // Stay in the scrolling area while it has something further on, even if it is off screen.
  const inView = items.filter((el) => el.closest('#view'));
  const best = (current.closest('#view') && nearest(inView, current, a, horizontal, sign)) || nearest(items, current, a, horizontal, sign);
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}

function nearest(items, current, a, horizontal, sign) {
  let best = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === current) continue;
    const b = el.getBoundingClientRect();
    const dx = (b.left + b.right - a.left - a.right) / 2;
    const dy = (b.top + b.bottom - a.top - a.bottom) / 2;
    const forward = (horizontal ? dx : dy) * sign;
    if (forward < 4) continue;
    // Gap between the two boxes on the other axis (0 when they overlap).
    const gap = horizontal ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    if (horizontal && gap > 0) continue;
    const score = forward + gap * 3 + Math.abs(horizontal ? dy : dx) * 0.3;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}
