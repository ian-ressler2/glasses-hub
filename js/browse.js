// Browse and search Apple Music and Apple Podcasts inside the app.
// Uses Apple's public catalogue (no key or account). Searches go to Apple only when you use this.
import { h, button, iconButton, toast } from './ui.js';

const KINDS = {
  albums: { label: 'Albums', entity: 'album', media: 'music', chart: 'topalbums' },
  songs: { label: 'Songs', entity: 'song', media: 'music', chart: 'topsongs' },
  podcasts: { label: 'Podcasts', entity: 'podcast', media: 'podcast', chart: 'toppodcasts' },
};
const country = () => (navigator.language.split('-')[1] || 'us').toLowerCase().slice(0, 2);
const bigger = (url) => url?.replace(/\/\d+x\d+bb/, '/300x300bb');

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

async function chart(kind) {
  const data = await getJson(`https://itunes.apple.com/${country()}/rss/${KINDS[kind].chart}/limit=18/json`);
  return [data.feed.entry || []].flat().map((e) => ({
    name: e['im:name'].label,
    by: e['im:artist']?.label || '',
    art: bigger(e['im:image']?.at(-1)?.label),
    url: [e.link].flat()[0]?.attributes.href,
  }));
}

async function search(kind, term) {
  const { entity, media } = KINDS[kind];
  const q = new URLSearchParams({ term, entity, media, limit: 24, country: country() });
  const data = await getJson(`https://itunes.apple.com/search?${q}`);
  return data.results.map((r) => ({
    name: (kind === 'songs' ? r.trackName : r.collectionName) || r.trackName,
    by: r.artistName || '',
    art: bigger(r.artworkUrl100),
    url: (kind === 'albums' ? r.collectionViewUrl : r.trackViewUrl) || r.collectionViewUrl,
  }));
}

// Remembered while you move around the app.
let kind = 'albums';
let term = '';

export function browser(play, keep) {
  const tabs = h('div', { class: 'seg', role: 'group', 'aria-label': 'What to browse' });
  const input = h('input', { class: 'grow', type: 'search', value: term, placeholder: 'Search artists, albums, songs, podcasts', 'aria-label': 'Search', enterkeyhint: 'search' });
  const heading = h('p', { class: 'muted' });
  const grid = h('div', { class: 'covers' });
  let request = 0;

  async function load() {
    const mine = ++request;
    heading.textContent = 'Loading…';
    try {
      const items = (term ? await search(kind, term) : await chart(kind)).filter((x) => x.url && x.name);
      if (mine !== request) return;
      heading.textContent = !items.length ? 'Nothing found.' : term ? `Results for “${term}”` : `Popular ${KINDS[kind].label.toLowerCase()} right now`;
      grid.replaceChildren(...items.map((item) => h('div', { class: 'cover' },
        h('button', { type: 'button', class: 'cover-play', onclick: () => play(item.url, item.name) },
          item.art && h('img', { src: item.art, alt: '', loading: 'lazy' }), h('b', {}, item.name), h('small', {}, item.by)),
        iconButton('plus', `Save ${item.name}`, () => { keep(item.url, item.name); toast('Saved to your library'); }, { class: 'cover-save' }))));
    } catch {
      if (mine !== request) return;
      heading.textContent = 'Could not reach Apple’s catalogue. Check your connection.';
      grid.replaceChildren();
    }
  }
  const drawTabs = () => tabs.replaceChildren(...Object.entries(KINDS).map(([id, k]) => button(k.label, () => {
    kind = id; drawTabs(); tabs.querySelector('[aria-pressed="true"]').focus(); load();
  }, { 'aria-pressed': String(id === kind) })));
  drawTabs();
  load();

  const form = h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); term = input.value.trim(); load(); } },
    input, h('button', { type: 'submit', class: 'primary' }, 'Search'));
  input.addEventListener('input', () => { if (!input.value && term) { term = ''; load(); } });

  return h('div', { class: 'browse' }, form, h('div', {}, tabs), heading, grid);
}
