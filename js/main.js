// Hash router: "#/" is the list picker, "#/<list-id>" opens a list, "?s=..." shows a shared one.
import { loadRegistry, loadCategory, storage } from './store.js';
import { Board } from './board.js';
import { h } from './ui.js';

const app = document.getElementById('app');
let board = null;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { id: decodeURIComponent(path || ''), share: new URLSearchParams(query).get('s') };
}

async function renderHome() {
  document.title = 'Tier Lists';
  app.replaceChildren(h('div', { class: 'wrap' }, h('p', { class: 'muted' }, 'Loading…')));
  const cats = await loadRegistry();
  const cards = cats.map((c) => {
    const saved = storage.get('list.' + c.id);
    const ranked = saved?.tiers?.reduce((n, t) => n + (t.items?.length || 0), 0) || 0;
    return h('a', { class: 'card', href: `#/${c.id}` },
      h('span', { class: 'card-emoji', 'aria-hidden': 'true' }, c.emoji),
      h('h2', null, c.title),
      h('p', null, c.description),
      h('span', { class: 'card-meta' },
        `${c.items.length} ${c.itemNoun}`,
        ranked ? h('span', { class: 'pill' }, `${ranked} ranked`) : null));
  });
  app.replaceChildren(h('section', { class: 'wrap home' },
    h('div', { class: 'hero' },
      h('h1', null, 'Tier Lists'),
      h('p', null, 'Pick a list, drag everything into tiers, then send the link to your friends and argue about it.')),
    h('div', { class: 'cards' }, cards),
    h('p', { class: 'muted soon' }, 'More lists coming soon.')));
}

async function route() {
  board?.destroy();
  board = null;
  const { id, share } = parseHash();
  window.scrollTo({ top: 0 });
  try {
    if (!id) return await renderHome();
    const cat = await loadCategory(id);
    board = new Board(app, cat, { share });
    await board.init();
  } catch (err) {
    console.error(err);
    app.replaceChildren(h('section', { class: 'wrap' },
      h('h1', null, 'Hmm.'),
      h('p', { class: 'muted' }, err.message || 'Something went wrong.'),
      h('a', { class: 'btn', href: '#/' }, '← Back to all lists')));
  }
}

window.addEventListener('hashchange', route);
route();
