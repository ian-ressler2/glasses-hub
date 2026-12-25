// Plays services that offer an official embeddable player, inside the app.
// The frame lives outside the page area, so it keeps playing while you move around.
import { h, iconButton, button, setIcon, toast } from './ui.js';
import { icon } from './icons.js';
import { browser } from './browse.js';
import { state, save, cleanUrl } from './store.js';

// Turns an ordinary share link into the service's official player, or null.
export function parseEmbed(input) {
  let u;
  try { u = new URL(cleanUrl(input)); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  const parts = u.pathname.split('/').filter(Boolean);
  const out = (service, src, extra = {}) => ({ service, src, url: u.href, ...extra });
  const safe = (v) => (/^[\w-]+$/.test(v || '') ? v : '');

  if (['youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
    const id = safe(host === 'youtu.be' ? parts[0] : ['shorts', 'live', 'embed'].includes(parts[0]) ? parts[1] : u.searchParams.get('v'));
    const list = safe(u.searchParams.get('list'));
    if (!id && !list) return null;
    const q = new URLSearchParams({ enablejsapi: 1, playsinline: 1, autoplay: 1, origin: location.origin, ...(list && { list }) });
    return out('YouTube', `https://www.youtube.com/embed/${id || 'videoseries'}?${q}`, { remote: 'youtube' });
  }
  if (host === 'open.spotify.com') {
    const p = parts[0]?.startsWith('intl-') ? parts.slice(1) : parts;
    if (!['track', 'album', 'playlist', 'artist', 'episode', 'show'].includes(p[0]) || !safe(p[1])) return null;
    return out('Spotify', `https://open.spotify.com/embed/${p[0]}/${p[1]}`, { audio: true });
  }
  if (host === 'music.apple.com' || host === 'podcasts.apple.com') {
    if (parts.length < 3) return null;
    return out(host === 'music.apple.com' ? 'Apple Music' : 'Apple Podcasts', `https://embed.${host}${u.pathname}${u.search}${u.search ? '&' : '?'}theme=dark`, { audio: true });
  }
  if (host === 'twitch.tv') {
    const q = new URLSearchParams({ parent: location.hostname });
    if (parts[0] === 'videos' && /^\d+$/.test(parts[1])) q.set('video', parts[1]);
    else if (parts.length === 1 && safe(parts[0]) && !['directory', 'settings', 'downloads'].includes(parts[0])) q.set('channel', parts[0]);
    else return null;
    return out('Twitch', `https://player.twitch.tv/?${q}`);
  }
  if (host === 'vimeo.com') {
    return /^\d+$/.test(parts[0]) ? out('Vimeo', `https://player.vimeo.com/video/${parts[0]}?autoplay=1`, { remote: 'vimeo' }) : null;
  }
  if (host === 'soundcloud.com' && parts.length >= 2) {
    return out('SoundCloud', `https://w.soundcloud.com/player/?${new URLSearchParams({ url: u.href, visual: true })}`, { audio: true });
  }
  return null;
}

export function titleFor(e) {
  const slug = new URL(e.url).pathname.split('/').filter(Boolean).find((p, i, all) => i === all.length - 2 && /[a-z]-/i.test(p));
  return slug && e.service.startsWith('Apple') ? decodeURIComponent(slug).replace(/-/g, ' ') : `${e.service} link`;
}

// ---------- the one persistent player ----------
let box;
let frame;
let current = null;
let playing = false;
let time = 0;
let onMediaScreen = false;
let playButton;
let remoteButtons = [];
let label;
let beforePlay = () => {};
export const onEmbedStart = (fn) => { beforePlay = fn; };

const post = (message) => {
  if (!frame || !current?.remote) return;
  frame.contentWindow.postMessage(current.remote === 'youtube' ? JSON.stringify(message) : message, new URL(current.src).origin);
};
const yt = (func, ...args) => post({ event: 'command', func, args });
function setPlaying(on) {
  playing = on;
  setIcon(playButton, on ? 'pause' : 'play', on ? 'Pause' : 'Play');
}
export const hasRemote = () => !!current?.remote;
export const hasEmbed = () => !!current;
export function toggleEmbed() {
  if (!current?.remote) return toast('Use the play button inside this player.');
  if (current.remote === 'youtube') yt(playing ? 'pauseVideo' : 'playVideo');
  else post({ method: playing ? 'pause' : 'play' });
  setPlaying(!playing);
}
export function pauseEmbed() {
  if (!current?.remote || !playing) return;
  if (current.remote === 'youtube') yt('pauseVideo'); else post({ method: 'pause' });
  setPlaying(false);
}
export function skipEmbed(seconds) {
  if (!current?.remote) return;
  time = Math.max(0, time + seconds);
  if (current.remote === 'youtube') yt('seekTo', time, true); else post({ method: 'setCurrentTime', value: time });
}

window.addEventListener('message', (e) => {
  if (!frame || e.source !== frame.contentWindow) return;
  let data = e.data;
  try { if (typeof data === 'string') data = JSON.parse(data); } catch { return; }
  if (current.remote === 'youtube' && data?.info) {
    if (Number.isFinite(data.info.currentTime)) time = data.info.currentTime;
    if (Number.isFinite(data.info.playerState)) setPlaying(data.info.playerState === 1);
  }
  if (current.remote === 'vimeo') {
    if (data?.event === 'ready') ['play', 'pause', 'timeupdate'].forEach((value) => post({ method: 'addEventListener', value }));
    if (data?.event === 'play' || data?.event === 'pause') setPlaying(data.event === 'play');
    if (data?.event === 'timeupdate') time = data.data.seconds;
  }
});

export function closeEmbed() {
  frame?.remove();
  frame = null;
  current = null;
  playing = false;
  box.hidden = true;
}

export function placeEmbed(isMedia, hide = false) {
  onMediaScreen = isMedia;
  if (!box) return;
  box.hidden = !current || hide;
  box.classList.toggle('big', isMedia);
  box.classList.toggle('mini', !isMedia);
}

export function mountPlayer(goMedia) {
  playButton = iconButton('play', 'Play', toggleEmbed, { class: 'primary' });
  remoteButtons = [iconButton('back10', 'Back 10 seconds', () => skipEmbed(-10)), playButton, iconButton('fwd30', 'Forward 30 seconds', () => skipEmbed(30))];
  label = h('span', { class: 'grow embed-title' });
  const holder = h('div', { class: 'embed-holder' });
  box = h('section', { id: 'media-box', hidden: true, 'aria-label': 'Now playing' }, holder,
    h('div', { class: 'embed-bar' }, label, ...remoteButtons,
      iconButton('full', 'Full screen', () => (holder.requestFullscreen ? holder.requestFullscreen().catch(() => {}) : toast('Use the full screen button inside the player.')), { class: 'only-big' }),
      iconButton('up', 'Open player', goMedia, { class: 'only-mini' }),
      iconButton('close', 'Stop and close', closeEmbed)));
  document.getElementById('view').before(box);
}

export function playEmbed(e, name) {
  beforePlay();
  frame?.remove();
  current = e;
  time = 0;
  frame = h('iframe', {
    src: e.src, title: name || titleFor(e), allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write',
    allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin',
  });
  frame.addEventListener('load', () => { if (current?.remote === 'youtube') post({ event: 'listening', id: 1 }); });
  box.classList.toggle('audio', !!e.audio);
  box.querySelector('.embed-holder').replaceChildren(frame);
  label.textContent = name || titleFor(e);
  remoteButtons.forEach((b) => { b.hidden = !e.remote; });
  setPlaying(false);
  placeEmbed(onMediaScreen);
}

// ---------- the Media screen ----------
const EXAMPLES = [
  ['YouTube', 'Video, playlist or live link', 'https://www.youtube.com'],
  ['Spotify', 'Song, album, playlist or podcast', 'https://open.spotify.com'],
  ['Apple Music', 'Song, album or playlist', 'https://music.apple.com'],
  ['Apple Podcasts', 'Show or episode', 'https://podcasts.apple.com'],
  ['Twitch', 'Channel or video', 'https://www.twitch.tv'],
  ['Vimeo', 'Video link', 'https://vimeo.com'],
  ['SoundCloud', 'Track or playlist', 'https://soundcloud.com'],
];

export function mediaView() {
  const input = h('input', { class: 'grow', placeholder: 'Paste a link from YouTube, Spotify, Apple Music, Twitch…', 'aria-label': 'Media link', inputmode: 'url', autocapitalize: 'off', autocomplete: 'off', enterkeyhint: 'go' });
  const saved = h('div', { class: 'actions' });
  const draw = () => saved.replaceChildren(...(state.library.length ? state.library.map((item, i) => h('div', { class: 'saved' },
    h('button', { type: 'button', class: 'action grow', onclick: () => playEmbed(parseEmbed(item.url), item.name) }, icon('play'), h('span', {}, item.name, h('small', {}, parseEmbed(item.url).service))),
    iconButton('close', `Remove ${item.name}`, () => {
      state.library.splice(i, 1); save(); draw();
      toast(`Removed ${item.name}`, 5000, { label: 'Undo', run: () => { state.library.splice(i, 0, item); save(); draw(); } });
    }, { class: 'ghost' }))) : [h('p', { class: 'muted' }, 'Links you save appear here, ready to play in one tap.')]));
  draw();
  const read = () => {
    const e = parseEmbed(input.value);
    if (!e) toast('Paste a share link to one video, song, album, playlist or channel.', 5000);
    return e;
  };
  const name = h('input', { placeholder: 'Name (optional)', 'aria-label': 'Name for saved link', maxlength: 60 });
  const form = h('form', { class: 'card', onsubmit: (ev) => { ev.preventDefault(); const e = read(); if (e) playEmbed(e, name.value.trim()); } },
    h('div', { class: 'row' }, input, h('button', { type: 'submit', class: 'primary' }, 'Play')),
    h('div', { class: 'row' }, name, iconButton('plus', 'Save to library', () => {
      const e = read();
      if (!e) return;
      state.library.unshift({ name: name.value.trim() || titleFor(e), url: e.url });
      save(); draw(); input.value = ''; name.value = ''; toast('Saved');
    }, {}, true)));

  const keep = (url, title) => {
    if (state.library.some((x) => x.url === url)) return;
    state.library.unshift({ name: title.slice(0, 60), url });
    save(); draw();
  };
  const playUrl = (url, title) => {
    const e = parseEmbed(url);
    if (!e) return toast('That one cannot be played here.');
    playEmbed(e, title);
    document.getElementById('view').scrollTop = 0;
  };
  const catalogue = browser(playUrl, keep);

  return h('div', {},
    h('div', { class: 'page-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Plays inside the app'), h('h1', {}, 'Media'))),
    catalogue,
    h('div', { class: 'section-head' }, h('h2', {}, 'Your library')), saved,
    h('details', { class: 'more' }, h('summary', {}, 'Play something from YouTube, Spotify, Twitch and others by link'), form,
    h('div', { class: 'section-head' }, h('h2', {}, 'Find something to play'), h('p', { class: 'muted' }, 'Open it there, then copy its share link')),
    h('div', { class: 'actions' }, EXAMPLES.map(([title, sub, url]) => h('a', { class: 'btn action', href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('search'), h('span', {}, title, h('small', {}, sub))))),
    h('p', { class: 'muted', style: 'margin-top:1rem' }, 'Netflix, Disney+, Hulu, Max, Prime Video, Apple TV+, Peacock, Paramount+ and Crunchyroll don’t allow playing inside other apps, so their tiles open the real thing. Music players may give short previews until the service recognises your sign-in; some browsers block that inside another app.')));
}
