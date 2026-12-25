// Video/music player and photo slideshow. Files never leave the device.
import { h, button, iconButton, setIcon, toast, keepAwake } from './ui.js';
import { icon } from './icons.js';
import { state, save } from './store.js';

const RESUME_KEY = 'glasseshub.resume';
const readResume = () => { try { return JSON.parse(localStorage.getItem(RESUME_KEY)) || {}; } catch { return {}; } };
const fileKey = (f) => `${f.name}|${f.size}`;
function storeResume(file, time, duration) {
  if (!file || !Number.isFinite(duration)) return;
  const map = readResume();
  if (time < 10 || time > duration - 20) delete map[fileKey(file)];
  else map[fileKey(file)] = { t: Math.floor(time), d: Math.floor(duration), at: Date.now() };
  const newest = Object.entries(map).sort((a, b) => b[1].at - a[1].at).slice(0, 200);
  try { localStorage.setItem(RESUME_KEY, JSON.stringify(Object.fromEntries(newest))); } catch { /* storage full */ }
}

export const recentVideos = () => Object.entries(readResume()).sort((a, b) => b[1].at - a[1].at).slice(0, 6)
  .map(([key, v]) => ({ name: key.slice(0, key.lastIndexOf('|')), time: v.t, progress: v.d ? v.t / v.d : 0 }));

const stamp = (s) => {
  if (!Number.isFinite(s)) return '0:00';
  const m = Math.floor(s / 60) % 60;
  const hours = Math.floor(s / 3600);
  return `${hours ? hours + ':' + String(m).padStart(2, '0') : m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

export function parseSubtitles(text) {
  const time = (s) => s.trim().split(/\s+/)[0].replace(',', '.').split(':').reduce((acc, p) => acc * 60 + parseFloat(p), 0);
  return text.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n{2,}/).flatMap((block) => {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) return [];
    const [a, b] = lines[i].split('-->');
    const body = lines.slice(i + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim();
    const start = time(a);
    const end = time(b);
    return body && Number.isFinite(start) && Number.isFinite(end) ? [{ start, end, text: body }] : [];
  });
}

async function readText(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function acceptDrop(stage, onFiles) {
  stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('drop'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
  stage.addEventListener('drop', (e) => { e.preventDefault(); stage.classList.remove('drop'); onFiles([...e.dataTransfer.files]); });
}

// Built once and reused, so your playlist survives moving around the app.
let player;
function buildPlayer() {
  let queue = [];
  let subFiles = [];
  let index = -1;
  let cues = [];
  let delay = 0;
  let url = '';
  let lastSave = 0;
  let hideTimer;

  const video = h('video', { playsinline: true, preload: 'metadata' });
  const subs = h('div', { class: 'subs' });
  const empty = h('div', { class: 'empty' }, icon('film'), h('h2', {}, 'Your private cinema'),
    h('p', { class: 'muted' }, 'Open or drop video and music files. Add .srt or .vtt subtitles at the same time.'),
    iconButton('folder', 'Open files', (e) => { e.stopPropagation(); pick.click(); }, { class: 'primary' }, true));
  const stage = h('div', { class: 'stage', tabindex: '0', 'aria-label': 'Video. Enter plays or pauses, left and right seek.' }, video, empty);
  const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Seek' });
  const time = h('span', { class: 'time' }, '0:00 / 0:00');
  const list = h('ul', { class: 'list' });
  const current = () => queue[index];

  // Controls fade away while playing, and come back on any movement.
  function poke() {
    stage.classList.remove('idle');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (video.paused) return;
      if (osd.contains(document.activeElement)) stage.focus({ preventScroll: true });
      stage.classList.add('idle');
    }, 3500);
  }

  const toggle = () => { if (!current()) return; video.paused ? video.play() : video.pause(); };
  const skip = (s) => { if (current()) { video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + s)); poke(); } };
  const setFull = (on) => { stage.classList.toggle('full', on); if (on) stage.focus(); poke(); };
  function fullscreen() {
    if (stage.classList.contains('full')) {
      if (document.fullscreenElement) document.exitFullscreen();
      setFull(false);
    } else if (stage.requestFullscreen) {
      setFull(true);
      stage.requestFullscreen().catch(() => {});
    } else if (video.webkitEnterFullscreen && current()) {
      video.webkitEnterFullscreen(); // iPhone
    } else setFull(true);
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });

  const playButton = iconButton('play', 'Play', toggle, { class: 'primary' });
  const osd = h('div', { class: 'osd', hidden: true, onclick: (e) => e.stopPropagation() }, seek,
    h('div', { class: 'transport' }, time,
      iconButton('prev', 'Previous', () => play(index - 1), { class: 'ghost' }),
      iconButton('back10', 'Back 10 seconds', () => skip(-10), { class: 'ghost' }),
      playButton,
      iconButton('fwd30', 'Forward 30 seconds', () => skip(30), { class: 'ghost' }),
      iconButton('next', 'Next', () => play(index + 1), { class: 'ghost' }),
      h('span', { class: 'spacer' }, iconButton('full', 'Full screen', () => fullscreen(), { class: 'ghost' }))));
  stage.append(osd, subs);
  stage.addEventListener('pointermove', poke);
  // On touch, the first tap only shows the controls.
  stage.addEventListener('click', () => { if (stage.classList.contains('idle')) poke(); else { toggle(); poke(); } });

  function renderList() {
    list.replaceChildren(...(queue.length > 1 ? queue.map((file, i) => h('li', {}, button(file.name, () => play(i), { class: 'grow', 'aria-pressed': String(i === index) }))) : []));
  }

  async function loadSubs(file) {
    cues = file ? parseSubtitles(await readText(file)) : [];
    delay = 0;
    subs.textContent = '';
    if (file) toast(cues.length ? `Subtitles: ${file.name}` : `No subtitles found in ${file.name}`);
    syncNativeTrack();
  }

  // Copies cues into the browser's own track, used by iPhone's native fullscreen.
  let track;
  function syncNativeTrack() {
    track ||= video.addTextTrack('subtitles', 'Subtitles');
    track.mode = 'hidden';
    [...(track.cues || [])].forEach((c) => track.removeCue(c));
    cues.forEach((c) => track.addCue(new VTTCue(c.start + delay, Math.max(c.end + delay, c.start + delay), c.text)));
  }
  video.addEventListener('webkitbeginfullscreen', () => { if (track) track.mode = 'showing'; });
  video.addEventListener('webkitendfullscreen', () => { if (track) track.mode = 'hidden'; });

  function play(i) {
    if (!queue[i]) return;
    storeResume(current(), video.currentTime, video.duration);
    index = i;
    const file = queue[i];
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    video.src = url;
    empty.hidden = true;
    osd.hidden = false;
    toolbar.hidden = false;
    const base = file.name.replace(/\.[^.]+$/, '').toLowerCase();
    const match = subFiles.find((s) => s.name.toLowerCase().startsWith(base)) || (queue.length === 1 ? subFiles[0] : null);
    loadSubs(match);
    video.addEventListener('loadedmetadata', () => {
      const saved = readResume()[fileKey(file)];
      if (saved && saved.t < video.duration) { video.currentTime = saved.t; toast(`Resumed at ${stamp(saved.t)}`, 5000, { label: 'Start over', run: () => { video.currentTime = 0; } }); }
    }, { once: true });
    video.play().catch(() => toast('Press Play to start'));
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: file.name, artist: 'Glasses Hub' });
    renderList();
  }

  function open(files) {
    const media = files.filter((f) => !/\.(srt|vtt)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const newSubs = files.filter((f) => /\.(srt|vtt)$/i.test(f.name));
    subFiles = newSubs.concat(subFiles);
    if (media.length) { queue = media; index = -1; play(0); stage.focus({ preventScroll: true }); }
    else if (newSubs.length) loadSubs(newSubs[0]);
  }
  const pick = h('input', { type: 'file', multiple: true, hidden: true, accept: 'video/*,audio/*,.mkv,.srt,.vtt', onchange: () => { open([...pick.files]); pick.value = ''; } });
  acceptDrop(stage, open);

  const speed = h('select', { 'aria-label': 'Speed', onchange: (e) => { video.playbackRate = +e.target.value; } },
    [0.75, 1, 1.25, 1.5, 2].map((v) => h('option', { value: v, selected: v === 1 }, `${v}× speed`)));
  const fit = h('select', { 'aria-label': 'Picture fit', onchange: (e) => { stage.classList.remove('fill', 'stretch'); if (e.target.value) stage.classList.add(e.target.value); } },
    h('option', { value: '' }, 'Fit picture'), h('option', { value: 'fill' }, 'Fill screen'), h('option', { value: 'stretch' }, 'Stretch (3D half-SBS)'));
  const nudge = (s) => () => { delay += s; syncNativeTrack(); toast(`Subtitle delay ${delay.toFixed(1)}s`); };
  const resize = (s) => () => { state.settings.subscale = Math.min(2.5, Math.max(0.7, state.settings.subscale + s)); save(); document.documentElement.style.setProperty('--subscale', state.settings.subscale); };

  video.addEventListener('timeupdate', () => {
    const t = video.currentTime;
    const cue = cues.filter((c) => t >= c.start + delay && t <= c.end + delay).map((c) => c.text).join('\n');
    if (subs.textContent !== cue) subs.textContent = cue;
    const ratio = video.duration ? t / video.duration : 0;
    if (document.activeElement !== seek) seek.value = ratio * 1000;
    seek.style.setProperty('--p', `${ratio * 100}%`);
    time.textContent = `${stamp(t)} / ${stamp(video.duration)}`;
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); storeResume(current(), t, video.duration); }
  });
  seek.addEventListener('input', () => { if (video.duration) video.currentTime = (seek.value / 1000) * video.duration; poke(); });
  video.addEventListener('play', () => { setIcon(playButton, 'pause', 'Pause'); keepAwake('video', true); poke(); });
  video.addEventListener('pause', () => { setIcon(playButton, 'play', 'Play'); keepAwake('video', false); storeResume(current(), video.currentTime, video.duration); poke(); });
  video.addEventListener('ended', () => { storeResume(current(), video.currentTime, video.duration); if (index < queue.length - 1) play(index + 1); });
  video.addEventListener('error', () => { if (current()) toast('This browser cannot play that file. MP4 (H.264 or HEVC) works best; many MKV files will not open.', 7000); });
  window.addEventListener('pagehide', () => storeResume(current(), video.currentTime, video.duration));

  if ('mediaSession' in navigator) {
    const actions = { play: () => video.play(), pause: () => video.pause(), seekbackward: () => skip(-10), seekforward: () => skip(30), previoustrack: () => play(index - 1), nexttrack: () => play(index + 1) };
    for (const [name, fn] of Object.entries(actions)) { try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* unsupported */ } }
  }

  const recent = h('div', {});
  function drawRecent() {
    const items = recentVideos();
    recent.replaceChildren(...(items.length ? [
      h('div', { class: 'section-head' }, h('h2', {}, 'Continue watching'), h('p', { class: 'muted' }, 'Pick the same file again to resume')),
      h('div', { class: 'actions' }, items.map((v) => h('button', { type: 'button', class: 'action resume-item', onclick: () => pick.click() },
        h('span', {}, v.name), h('small', {}, `Stopped at ${stamp(v.time)}`), h('div', { class: 'meter' }, h('i', { style: `width:${Math.round(v.progress * 100)}%` }))))),
    ] : []));
  }

  const toolbar = h('div', { class: 'row toolbar', hidden: true }, iconButton('folder', 'Open files', () => pick.click(), {}, true), speed, fit,
      iconButton('captions', 'Subtitles earlier', nudge(-0.5), {}, true), iconButton('captions', 'Subtitles later', nudge(0.5), {}, true),
      button('A−', resize(-0.15), { 'aria-label': 'Smaller subtitles' }), button('A+', resize(0.15), { 'aria-label': 'Bigger subtitles' }));
  const root = h('div', {}, stage, toolbar, list, recent, pick);

  return { view: () => { drawRecent(); return root; }, stage, toggle, skip, fullscreen, poke, video };
}

export const getPlayer = () => (player ||= buildPlayer());

let show;
function buildSlideshow() {
  let files = [];
  let i = 0;
  let timer = null;
  let url = '';
  const img = h('img', { alt: '', hidden: true });
  const empty = h('div', { class: 'empty' }, icon('photos'), h('h2', {}, 'Slideshow'),
    h('p', { class: 'muted' }, 'Pick or drop photos from this device.'),
    iconButton('folder', 'Pick photos', (e) => { e.stopPropagation(); pick.click(); }, { class: 'primary' }, true));
  const stage = h('div', { class: 'stage', tabindex: '0', 'aria-label': 'Slideshow. Left and right change photo.' }, img, empty);
  const count = h('span', { class: 'muted' });
  const playButton = iconButton('play', 'Play', () => toggle(), { class: 'primary' });

  function draw() {
    if (!files.length) return;
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(files[i]);
    // A fresh element each time gives a soft cross-fade.
    const next = img.cloneNode();
    next.hidden = false;
    next.src = url;
    stage.querySelector('img').replaceWith(next);
    empty.hidden = true;
    count.textContent = `${i + 1} of ${files.length}`;
  }
  const step = (n) => { if (!files.length) return; i = (i + n + files.length) % files.length; draw(); };
  function stop() { clearInterval(timer); timer = null; setIcon(playButton, 'play', 'Play'); keepAwake('slides', false); }
  function start() {
    if (!files.length) return;
    clearInterval(timer);
    timer = setInterval(() => step(1), state.settings.slideSec * 1000);
    setIcon(playButton, 'pause', 'Pause');
    keepAwake('slides', true);
  }
  const toggle = () => (timer ? stop() : start());
  const setFull = (on) => stage.classList.toggle('full', on);
  function fullscreen() {
    if (stage.classList.contains('full')) { if (document.fullscreenElement) document.exitFullscreen(); setFull(false); }
    else { setFull(true); stage.focus(); stage.requestFullscreen?.().catch(() => {}); }
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });
  stage.addEventListener('click', () => (stage.classList.contains('full') ? fullscreen() : toggle()));

  function open(chosen) {
    const images = chosen.filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    files = images; i = 0; toolbar.hidden = false; draw(); start();
  }
  const pick = h('input', { type: 'file', multiple: true, hidden: true, accept: 'image/*', onchange: () => { open([...pick.files]); pick.value = ''; } });
  acceptDrop(stage, open);
  const seconds = h('select', { 'aria-label': 'Seconds per photo', onchange: (e) => { state.settings.slideSec = +e.target.value; save(); if (timer) start(); } },
    [4, 8, 15, 30, 60].map((v) => h('option', { value: v, selected: v === state.settings.slideSec }, `${v} seconds`)));
  const shuffle = () => { for (let n = files.length - 1; n > 0; n--) { const j = Math.floor(Math.random() * (n + 1)); [files[n], files[j]] = [files[j], files[n]]; } i = 0; draw(); };

  const toolbar = h('div', { class: 'row toolbar', hidden: true }, iconButton('folder', 'Pick photos', () => pick.click(), {}, true),
      iconButton('left', 'Previous photo', () => step(-1)), playButton, iconButton('right', 'Next photo', () => step(1)),
      iconButton('shuffle', 'Shuffle', shuffle), iconButton('full', 'Full screen', fullscreen), seconds, count);
  const root = h('div', {}, stage, toolbar, pick);
  return { root, stage, toggle, step, stop, fullscreen };
}

export const getSlideshow = () => (show ||= buildSlideshow());
