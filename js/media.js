// Video/music player and photo slideshow. Files never leave the device.
import { h, button, toast, keepAwake } from './ui.js';
import { state, save } from './store.js';

const RESUME_KEY = 'glasseshub.resume';
const readResume = () => { try { return JSON.parse(localStorage.getItem(RESUME_KEY)) || {}; } catch { return {}; } };
const fileKey = (f) => `${f.name}|${f.size}`;
function storeResume(file, time, duration) {
  if (!file || !Number.isFinite(duration)) return;
  const map = readResume();
  if (time < 10 || time > duration - 20) delete map[fileKey(file)];
  else map[fileKey(file)] = { t: Math.floor(time), at: Date.now() };
  const newest = Object.entries(map).sort((a, b) => b[1].at - a[1].at).slice(0, 200);
  try { localStorage.setItem(RESUME_KEY, JSON.stringify(Object.fromEntries(newest))); } catch { /* storage full */ }
}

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

  const video = h('video', { playsinline: true, preload: 'metadata' });
  const subs = h('div', { class: 'subs' });
  const hint = h('div', { class: 'hint' }, 'Open video or music files from this device. Add .srt or .vtt subtitle files at the same time.');
  const stage = h('div', { class: 'stage', tabindex: '0', 'aria-label': 'Video. Enter plays or pauses, left and right seek.' }, video, subs, hint);
  const seek = h('input', { type: 'range', class: 'seek', min: 0, max: 1000, value: 0, 'aria-label': 'Seek' });
  const time = h('span', {}, '0:00 / 0:00');
  const list = h('ul', { class: 'list' });
  const current = () => queue[index];

  function renderList() {
    list.replaceChildren(...queue.map((file, i) => h('li', {}, button(file.name, () => play(i), { class: 'grow', 'aria-pressed': String(i === index) }))));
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
    hint.hidden = true;
    const base = file.name.replace(/\.[^.]+$/, '').toLowerCase();
    const match = subFiles.find((s) => s.name.toLowerCase().startsWith(base)) || (queue.length === 1 ? subFiles[0] : null);
    loadSubs(match);
    video.addEventListener('loadedmetadata', () => {
      const saved = readResume()[fileKey(file)];
      if (saved && saved.t < video.duration) { video.currentTime = saved.t; toast(`Resumed at ${stamp(saved.t)}`); }
    }, { once: true });
    video.play().catch(() => toast('Press Play to start'));
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: file.name, artist: 'Glasses Hub' });
    renderList();
  }

  const toggle = () => { if (!current()) return; video.paused ? video.play() : video.pause(); };
  const skip = (s) => { if (current()) video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + s)); };
  const setFull = (on) => { stage.classList.toggle('full', on); exit.hidden = !on; if (on) stage.focus(); };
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

  const exit = button('✕', (e) => { e.stopPropagation(); fullscreen(); }, { 'aria-label': 'Exit full screen', style: 'position:absolute;top:4%;right:4%;opacity:.5', hidden: true });
  stage.append(exit);
  stage.addEventListener('click', toggle);

  const playButton = button('Play', toggle, { class: 'primary' });
  const pick = h('input', {
    type: 'file', multiple: true, hidden: true, accept: 'video/*,audio/*,.mkv,.srt,.vtt',
    onchange: () => {
      const files = [...pick.files];
      const media = files.filter((f) => !/\.(srt|vtt)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const newSubs = files.filter((f) => /\.(srt|vtt)$/i.test(f.name));
      subFiles = newSubs.concat(subFiles);
      if (media.length) { queue = media; index = -1; play(0); }
      else if (newSubs.length) loadSubs(newSubs[0]);
      pick.value = '';
    },
  });

  const speed = h('select', { 'aria-label': 'Speed', onchange: (e) => { video.playbackRate = +e.target.value; } },
    [0.75, 1, 1.25, 1.5, 2].map((v) => h('option', { value: v, selected: v === 1 }, `${v}×`)));
  const fit = h('select', { 'aria-label': 'Picture fit', onchange: (e) => { stage.classList.remove('fill', 'stretch'); if (e.target.value) stage.classList.add(e.target.value); } },
    h('option', { value: '' }, 'Fit'), h('option', { value: 'fill' }, 'Fill'), h('option', { value: 'stretch' }, 'Stretch (3D half-SBS)'));
  const nudge = (s) => () => { delay += s; syncNativeTrack(); toast(`Subtitle delay ${delay.toFixed(1)}s`); };
  const resize = (s) => () => { state.settings.subscale = Math.min(2.5, Math.max(0.7, state.settings.subscale + s)); save(); document.documentElement.style.setProperty('--subscale', state.settings.subscale); };

  video.addEventListener('timeupdate', () => {
    const t = video.currentTime;
    const cue = cues.filter((c) => t >= c.start + delay && t <= c.end + delay).map((c) => c.text).join('\n');
    if (subs.textContent !== cue) subs.textContent = cue;
    if (document.activeElement !== seek) seek.value = video.duration ? (t / video.duration) * 1000 : 0;
    time.textContent = `${stamp(t)} / ${stamp(video.duration)}`;
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); storeResume(current(), t, video.duration); }
  });
  seek.addEventListener('input', () => { if (video.duration) video.currentTime = (seek.value / 1000) * video.duration; });
  video.addEventListener('play', () => { playButton.textContent = 'Pause'; keepAwake('video', true); });
  video.addEventListener('pause', () => { playButton.textContent = 'Play'; keepAwake('video', false); storeResume(current(), video.currentTime, video.duration); });
  video.addEventListener('ended', () => { storeResume(current(), video.currentTime, video.duration); if (index < queue.length - 1) play(index + 1); });
  video.addEventListener('error', () => { if (current()) toast('This browser cannot play that file. MP4 (H.264 or HEVC) works best; many MKV files will not open.', 7000); });
  window.addEventListener('pagehide', () => storeResume(current(), video.currentTime, video.duration));

  if ('mediaSession' in navigator) {
    const actions = { play: () => video.play(), pause: () => video.pause(), seekbackward: () => skip(-10), seekforward: () => skip(30), previoustrack: () => play(index - 1), nexttrack: () => play(index + 1) };
    for (const [name, fn] of Object.entries(actions)) { try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* unsupported */ } }
  }

  const root = h('section', {},
    stage,
    h('div', { class: 'controls' }, button('Open files', () => pick.click()), playButton, button('−10s', () => skip(-10)), button('+30s', () => skip(30)), button('Full screen', fullscreen), seek, time),
    h('div', { class: 'controls' }, button('Previous', () => play(index - 1)), button('Next', () => play(index + 1)), speed, fit,
      button('Subs −0.5s', nudge(-0.5)), button('Subs +0.5s', nudge(0.5)), button('Subs smaller', resize(-0.15)), button('Subs bigger', resize(0.15))),
    list, pick);

  return { root, stage, toggle, skip, fullscreen, video };
}

export const getPlayer = () => (player ||= buildPlayer());

let show;
function buildSlideshow() {
  let files = [];
  let i = 0;
  let timer = null;
  let url = '';
  const img = h('img', { alt: '', hidden: true });
  const hint = h('div', { class: 'hint' }, 'Pick photos from this device to start a slideshow.');
  const stage = h('div', { class: 'stage', tabindex: '0', 'aria-label': 'Slideshow. Left and right change photo.' }, img, hint);
  const count = h('span', {});
  const playButton = button('Play', () => toggle(), { class: 'primary' });

  function draw() {
    if (!files.length) return;
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(files[i]);
    img.src = url;
    img.hidden = false;
    hint.hidden = true;
    count.textContent = `${i + 1} of ${files.length}`;
  }
  const step = (n) => { if (!files.length) return; i = (i + n + files.length) % files.length; draw(); };
  function stop() { clearInterval(timer); timer = null; playButton.textContent = 'Play'; keepAwake('slides', false); }
  function start() {
    if (!files.length) return;
    clearInterval(timer);
    timer = setInterval(() => step(1), state.settings.slideSec * 1000);
    playButton.textContent = 'Pause';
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

  const pick = h('input', { type: 'file', multiple: true, hidden: true, accept: 'image/*', onchange: () => { if (!pick.files.length) return; files = [...pick.files]; i = 0; draw(); start(); pick.value = ''; } });
  const seconds = h('select', { 'aria-label': 'Seconds per photo', onchange: (e) => { state.settings.slideSec = +e.target.value; save(); if (timer) start(); } },
    [4, 8, 15, 30, 60].map((v) => h('option', { value: v, selected: v === state.settings.slideSec }, `${v} seconds`)));
  const shuffle = () => { for (let n = files.length - 1; n > 0; n--) { const j = Math.floor(Math.random() * (n + 1)); [files[n], files[j]] = [files[j], files[n]]; } i = 0; draw(); };

  const root = h('section', {}, stage,
    h('div', { class: 'controls' }, button('Pick photos', () => pick.click()), playButton, button('◀', () => step(-1), { 'aria-label': 'Previous photo' }), button('▶', () => step(1), { 'aria-label': 'Next photo' }), button('Shuffle', shuffle), button('Full screen', fullscreen), seconds, count),
    pick);
  return { root, stage, toggle, step, stop, fullscreen };
}

export const getSlideshow = () => (show ||= buildSlideshow());
