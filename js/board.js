// The tier list editor for one category.
import { h, uid, validColor, textOn, debounce, toast, openDialog, closeDialog, confirmDialog } from './ui.js';
import { storage, encodeShare, decodeShare, resolveImage } from './store.js';
import { renderImage, imageDialog } from './image.js';

const SWATCHES = ['#ff7f7f', '#ffbf7f', '#ffdf7f', '#ffff7f', '#bfff7f', '#7fff7f',
  '#7fffff', '#7fbfff', '#a78bfa', '#ff9fd6', '#d4d4d8', '#6b7280'];
const CUSTOM_COLOR = '#c4c9d4';

// Short labels (S, A+, 10/10) stay big; longer ones shrink to fit the label column.
const labelSize = (text) => (text.length <= 3 ? '' : text.length <= 8 ? '17px' : '13px');

export class Board {
  constructor(root, cat, { share } = {}) {
    this.root = root;
    this.cat = cat;
    this.shareCode = share || null;
    this.readonly = false;
    this.selected = null;
    this.query = '';
    this.filters = {};
    this.sortables = [];
    this.poolSortable = null;
    this.justDragged = false;
    this.onKey = (e) => {
      if (e.key === 'Escape' && this.selected) this.select(null);
    };
  }

  get key() {
    return 'list.' + this.cat.id;
  }

  async init() {
    let state = null;
    if (this.shareCode) {
      try {
        state = this.fromShare(await decodeShare(this.shareCode));
        this.readonly = true;
      } catch {
        toast('That share link looks broken, so here is your own list.');
        history.replaceState(null, '', `#/${this.cat.id}`);
      }
    }
    this.state = state || this.fromSaved(storage.get(this.key));
    document.addEventListener('keydown', this.onKey);
    this.render();
  }

  destroy() {
    this.killSortables();
    this.poolSortable?.destroy();
    document.removeEventListener('keydown', this.onKey);
  }

  // ---------- state ----------

  blankTiers() {
    return this.cat.tiers.map((t) => ({ id: uid('t'), label: t.label, color: t.color, items: [] }));
  }

  customItem(c) {
    return { id: c.id, name: c.name, label: c.name, subtitle: '', badge: 'Custom',
      image: c.image || '', color: CUSTOM_COLOR, tags: {}, custom: true };
  }

  // Rebuild the item lookup and drop anything unknown or duplicated.
  clean(state) {
    this.items = new Map(this.cat.items.map((i) => [i.id, i]));
    state.custom = (state.custom || [])
      .filter((c) => c && c.id && c.name && !this.items.has(String(c.id)))
      .map((c) => ({ id: String(c.id), name: String(c.name).slice(0, 80), image: resolveImage(c.image, location.href) }));
    for (const c of state.custom) this.items.set(c.id, this.customItem(c));
    const seen = new Set();
    state.tiers = (state.tiers || []).map((t) => ({
      id: uid('t'),
      label: String(t.label ?? '').slice(0, 40),
      color: validColor(t.color),
      items: (Array.isArray(t.items) ? t.items : []).map(String)
        .filter((id) => this.items.has(id) && !seen.has(id) && seen.add(id)),
    }));
    if (!state.tiers.length) state.tiers = this.blankTiers();
    state.author = String(state.author || '').slice(0, 30);
    return state;
  }

  fromSaved(raw) {
    if (!raw || !Array.isArray(raw.tiers)) {
      return this.clean({ tiers: this.blankTiers(), custom: [], author: storage.get('author') || '' });
    }
    return this.clean({ tiers: raw.tiers, custom: raw.custom, author: storage.get('author') || '' });
  }

  fromShare(obj) {
    if (!obj || !Array.isArray(obj.t)) throw new Error('bad share');
    return this.clean({
      author: obj.a,
      tiers: obj.t.map(([label, color, items]) => ({ label, color, items })),
      custom: (obj.c || []).map(([id, name, image]) => ({ id, name, image })),
    });
  }

  toShare() {
    const ranked = this.rankedSet();
    return {
      v: 1,
      a: this.state.author || undefined,
      t: this.state.tiers.map((t) => [t.label, t.color, t.items]),
      c: this.state.custom.filter((c) => ranked.has(c.id)).map((c) => [c.id, c.name, c.image || '']),
    };
  }

  save() {
    if (this.readonly) return;
    storage.set(this.key, {
      tiers: this.state.tiers.map(({ label, color, items }) => ({ label, color, items })),
      custom: this.state.custom,
      updated: Date.now(),
    });
  }

  rankedSet() {
    return new Set(this.state.tiers.flatMap((t) => t.items));
  }

  tierOf(id) {
    return this.state.tiers.find((t) => t.items.includes(id))?.id || 'pool';
  }

  // ---------- rendering ----------

  render() {
    this.killSortables();
    this.poolSortable?.destroy();
    this.poolSortable = null;
    this.selected = null;
    const { cat } = this;
    document.title = `${cat.title} · Tier Lists`;

    const btn = (label, act, cls = '') => h('button', { class: `btn ${cls}`, 'data-act': act }, label);
    const actions = this.readonly
      ? [btn('Save image', 'image')]
      : [btn('Share link', 'share', 'primary'), btn('Save image', 'image'), btn('Add row', 'add-tier'), btn('Reset', 'reset', 'ghost')];

    const banner = this.readonly
      ? h('div', { class: 'shared-banner' },
        h('div', null,
          h('strong', null, this.state.author ? `${this.state.author}'s` : "A friend's"),
          ` ${cat.title} tier list`),
        h('div', { class: 'banner-actions' },
          h('button', { class: 'btn primary', onclick: () => this.leaveShared(false) }, 'Make my own'),
          h('button', { class: 'btn', onclick: () => this.leaveShared(true) }, 'Edit a copy')))
      : null;

    this.tiersEl = h('div', { class: 'tiers' });
    this.poolEl = h('div', { class: 'pool-items', 'data-list': 'pool' });
    this.poolCount = h('span', { class: 'count' });
    this.poolEmpty = h('p', { class: 'pool-empty', hidden: true });
    this.placebar = h('div', { class: 'placebar', hidden: true, role: 'toolbar', 'aria-label': 'Move selected item' });

    const pool = this.readonly ? null : h('aside', { class: 'pool' },
      h('div', { class: 'pool-head' },
        h('div', { class: 'pool-title' },
          h('h2', null, 'Unranked ', this.poolCount),
          h('button', { class: 'btn small', 'data-act': 'add-item' }, '+ Add your own')),
        h('input', { type: 'search', class: 'search', placeholder: `Search ${cat.itemNoun}…`, 'aria-label': 'Search',
          value: this.query, oninput: (e) => { this.query = e.target.value.trim().toLowerCase(); this.renderPool(); } }),
        cat.filters.length ? h('div', { class: 'filters' }, cat.filters.map((f) => this.filterSelect(f))) : null,
        h('p', { class: 'hint' }, 'Drag into a row, or tap one then pick a tier.')),
      this.poolEl,
      this.poolEmpty);

    const page = h('section', { class: 'board-page wrap' + (this.readonly ? ' is-readonly' : '') },
      h('div', { class: 'board-head' },
        h('div', { class: 'board-title' },
          h('a', { href: '#/', class: 'back' }, '← All lists'),
          h('h1', null, h('span', { class: 'emoji', 'aria-hidden': 'true' }, cat.emoji), ' ', cat.title)),
        h('div', { class: 'actions' }, actions)),
      banner,
      h('div', { class: 'layout' }, this.tiersEl, pool),
      cat.credits || cat.items.some((i) => i.credit)
        ? h('p', { class: 'credits' },
          cat.credits,
          cat.items.some((i) => i.credit) ? [' ', h('button', { class: 'linkish', 'data-act': 'photo-credits' }, 'Photo credits')] : null)
        : null,
      this.placebar);

    page.addEventListener('click', (e) => this.onClick(e));
    this.root.replaceChildren(page);
    this.renderTiers();
    if (!this.readonly) {
      this.renderPool();
      if (window.Sortable) this.poolSortable = Sortable.create(this.poolEl, this.sortOpts({ sort: false }));
    }
  }

  filterSelect(f) {
    const values = [...new Set(this.cat.items.map((i) => i.tags[f.key]).filter(Boolean))].sort();
    return h('select', { 'aria-label': f.label, onchange: (e) => { this.filters[f.key] = e.target.value; this.renderPool(); } },
      h('option', { value: '' }, `All ${f.label.toLowerCase()}s`.replace(/ss$/, 'ses').replace(/ys$/, 'ies')),
      values.map((v) => h('option', { value: v, selected: this.filters[f.key] === v }, v)));
  }

  tile(it) {
    const el = h('div', {
      class: 'tile' + (it.id === this.selected ? ' selected' : ''),
      'data-id': it.id,
      title: it.subtitle && !it.name.includes(it.subtitle) ? `${it.name} · ${it.subtitle}` : it.name,
      style: `--c:${it.color}`,
      tabindex: this.readonly ? null : '0',
    });
    if (it.image && this.cat.imageStyle === 'background') {
      el.classList.add('has-bg');
      el.append(h('img', { class: 'tile-bg', src: it.image, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' }));
      if (it.badge) el.append(h('span', { class: 'tile-badge' }, it.badge));
      el.append(h('span', { class: 'tile-label' }, it.label));
      if (it.subtitle && it.subtitle !== it.label) el.append(h('span', { class: 'tile-sub' }, it.subtitle));
    } else if (it.image) {
      el.classList.add('has-img');
      el.append(h('img', { src: it.image, alt: it.name, loading: 'lazy', draggable: 'false' }));
      if (it.label) el.append(h('span', { class: 'tile-cap' }, it.label));
    } else {
      if (it.badge) el.append(h('span', { class: 'tile-badge' }, it.badge));
      el.append(h('span', { class: 'tile-label' }, it.label));
      if (it.subtitle && it.subtitle !== it.label) el.append(h('span', { class: 'tile-sub' }, it.subtitle));
    }
    return el;
  }

  renderTiers() {
    this.killSortables();
    this.tiersEl.replaceChildren(...this.state.tiers.map((t) => {
      const label = this.readonly
        ? h('div', { class: 'tier-label' }, t.label)
        : h('button', { class: 'tier-label', 'data-edit': t.id, title: 'Edit this row', 'aria-label': `Edit row ${t.label}` }, t.label);
      label.style.fontSize = labelSize(t.label);
      label.style.background = t.color;
      label.style.color = textOn(t.color);
      return h('div', { class: 'tier' },
        label,
        h('div', { class: 'tier-items', 'data-list': t.id }, t.items.map((id) => this.tile(this.items.get(id)))));
    }));
    if (!this.readonly && window.Sortable) {
      for (const el of this.tiersEl.querySelectorAll('.tier-items')) this.sortables.push(Sortable.create(el, this.sortOpts()));
    }
  }

  matches(it) {
    if (this.query) {
      const hay = [it.name, it.label, it.subtitle, it.badge, ...Object.values(it.tags)].join(' ').toLowerCase();
      if (!this.query.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (it.custom) return true;
    return Object.entries(this.filters).every(([k, v]) => !v || it.tags[k] === v);
  }

  renderPool() {
    if (this.readonly) return;
    const ranked = this.rankedSet();
    const all = [...this.cat.items, ...this.state.custom.map((c) => this.items.get(c.id))];
    let total = 0;
    let shown = 0;
    const tiles = [];
    for (const it of all) {
      if (ranked.has(it.id)) continue;
      total++;
      const el = this.tile(it);
      if (this.matches(it)) shown++;
      else el.hidden = true;
      tiles.push(el);
    }
    this.poolEl.replaceChildren(...tiles);
    this.poolCount.textContent = shown === total ? `${total}` : `${shown} of ${total}`;
    this.poolEmpty.hidden = shown > 0;
    this.poolEmpty.textContent = total === 0 ? `All ${total + ranked.size} ranked. Nice.` : 'Nothing matches that search.';
  }

  // ---------- drag and drop ----------

  sortOpts(extra = {}) {
    return {
      group: 'tiers-' + this.cat.id,
      animation: 150,
      delay: 160,
      delayOnTouchOnly: true,
      touchStartThreshold: 6,
      forceFallback: true,
      fallbackOnBody: true,
      fallbackTolerance: 4,
      emptyInsertThreshold: 24,
      ghostClass: 'tile-ghost',
      chosenClass: 'tile-chosen',
      dragClass: 'tile-dragging',
      scroll: true,
      bubbleScroll: true,
      scrollSensitivity: 90,
      onStart: () => {
        this.select(null);
        document.body.classList.add('is-dragging');
      },
      onEnd: () => {
        document.body.classList.remove('is-dragging');
        this.justDragged = true;
        setTimeout(() => (this.justDragged = false), 80);
        this.syncFromDom();
      },
      ...extra,
    };
  }

  killSortables() {
    for (const s of this.sortables) s.destroy();
    this.sortables = [];
  }

  syncFromDom() {
    for (const t of this.state.tiers) {
      const el = this.tiersEl.querySelector(`.tier-items[data-list="${t.id}"]`);
      t.items = el ? [...el.children].map((c) => c.dataset.id).filter(Boolean) : [];
    }
    this.save();
    this.renderPool();
  }

  // ---------- tap to place ----------

  onClick(e) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act) return this.action(act);
    if (this.readonly) return;
    const edit = e.target.closest('[data-edit]');
    if (edit) return this.editTier(edit.dataset.edit);
    const tile = e.target.closest('.tile');
    if (tile && !this.justDragged) return this.select(this.selected === tile.dataset.id ? null : tile.dataset.id);
    // With something selected, tapping a row (or the pool) drops it there.
    const list = e.target.closest('[data-list]');
    if (list && this.selected && !tile) this.place(this.selected, list.dataset.list);
  }

  select(id) {
    this.selected = id;
    for (const el of this.root.querySelectorAll('.tile.selected')) el.classList.remove('selected');
    if (id) this.root.querySelector(`.tile[data-id="${CSS.escape(id)}"]`)?.classList.add('selected');
    this.renderPlacebar();
  }

  renderPlacebar() {
    const bar = this.placebar;
    const id = this.selected;
    this.root.querySelector('.board-page')?.classList.toggle('has-placebar', !!id);
    if (!id) {
      bar.hidden = true;
      return;
    }
    const it = this.items.get(id);
    const where = this.tierOf(id);
    bar.replaceChildren(
      h('div', { class: 'pb-title' }, 'Move ', h('strong', null, it.name), ' to'),
      h('div', { class: 'pb-btns' },
        this.state.tiers.map((t) => {
          const b = h('button', { class: 'pb-tier' + (where === t.id ? ' current' : ''), onclick: () => this.place(id, t.id) }, t.label || '·');
          b.style.background = t.color;
          b.style.color = textOn(t.color);
          return b;
        }),
        where !== 'pool' ? h('button', { class: 'btn small', onclick: () => this.place(id, 'pool') }, 'Unrank') : null,
        it.custom ? h('button', { class: 'btn small ghost danger', onclick: () => this.deleteCustom(id) }, 'Delete') : null,
        h('button', { class: 'pb-close', 'aria-label': 'Cancel', onclick: () => this.select(null) }, '✕')));
    bar.hidden = false;
  }

  place(id, to) {
    for (const t of this.state.tiers) t.items = t.items.filter((x) => x !== id);
    if (to !== 'pool') this.state.tiers.find((t) => t.id === to)?.items.push(id);
    this.select(null);
    this.save();
    this.renderTiers();
    this.renderPool();
    const el = this.root.querySelector(`.tile[data-id="${CSS.escape(id)}"]`);
    if (el) {
      el.classList.add('flash');
      if (to !== 'pool') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  // ---------- actions ----------

  action(act) {
    if (act === 'share') return this.share();
    if (act === 'image') return this.saveImage();
    if (act === 'reset') return this.reset();
    if (act === 'add-item') return this.addItem();
    if (act === 'photo-credits') return this.photoCredits();
    if (act === 'add-tier') {
      this.state.tiers.push({ id: uid('t'), label: 'New', color: SWATCHES[this.state.tiers.length % SWATCHES.length], items: [] });
      this.save();
      this.renderTiers();
    }
  }

  async editTier(tierId) {
    const t = this.state.tiers.find((x) => x.id === tierId);
    if (!t) return;
    let color = t.color;
    const label = h('input', { value: t.label, maxlength: '40', autocomplete: 'off', 'aria-label': 'Row label' });
    const picker = h('input', { type: 'color', value: color, 'aria-label': 'Custom colour' });
    const swatches = SWATCHES.map((c) => {
      const b = h('button', { type: 'button', class: 'swatch', 'aria-label': c, onclick: () => { color = c; picker.value = c; mark(); } });
      b.style.background = c;
      return b;
    });
    const preview = h('div', { class: 'tier-preview' });
    const mark = () => {
      swatches.forEach((b) => b.classList.toggle('on', b.getAttribute('aria-label') === color));
      preview.style.background = color;
      preview.style.color = textOn(color);
      preview.textContent = label.value || ' ';
      preview.style.fontSize = labelSize(label.value);
    };
    picker.addEventListener('input', () => { color = picker.value; mark(); });
    label.addEventListener('input', mark);
    label.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); closeDialog('save'); } });
    mark();
    const i = this.state.tiers.indexOf(t);
    const n = this.state.tiers.length;
    const form = h('form', { method: 'dialog', class: 'dlg-form' },
      h('h3', null, 'Edit row'),
      h('div', { class: 'tier-edit-top' }, preview, h('label', { class: 'field' }, 'Label', label)),
      h('div', { class: 'swatches' }, swatches, picker),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn small', value: 'up', disabled: i === 0 }, '↑ Move up'),
        h('button', { class: 'btn small', value: 'down', disabled: i === n - 1 }, '↓ Move down'),
        h('button', { class: 'btn small', value: 'add' }, '+ Row below'),
        h('button', { class: 'btn small', value: 'clear', disabled: !t.items.length }, 'Clear row'),
        h('button', { class: 'btn small danger', value: 'delete', disabled: n === 1 }, 'Delete row')),
      h('div', { class: 'dlg-foot' },
        h('button', { class: 'btn', value: 'cancel' }, 'Cancel'),
        h('button', { class: 'btn primary', value: 'save' }, 'Save')));
    const res = await openDialog(form, { onOpen: () => label.select() });
    if (!res || res === 'cancel') return;
    t.label = label.value.trim().slice(0, 40);
    t.color = validColor(color);
    const tiers = this.state.tiers;
    if (res === 'up' && i > 0) [tiers[i - 1], tiers[i]] = [tiers[i], tiers[i - 1]];
    if (res === 'down' && i < n - 1) [tiers[i + 1], tiers[i]] = [tiers[i], tiers[i + 1]];
    if (res === 'add') tiers.splice(i + 1, 0, { id: uid('t'), label: 'New', color: '#d4d4d8', items: [] });
    if (res === 'clear') t.items = [];
    if (res === 'delete' && n > 1) tiers.splice(i, 1);
    this.save();
    this.renderTiers();
    this.renderPool();
  }

  async addItem() {
    const name = h('input', { required: true, maxlength: '80', autocomplete: 'off', placeholder: `Name` });
    const image = h('input', { type: 'url', placeholder: 'https://… (optional)', autocomplete: 'off' });
    const form = h('form', { method: 'dialog', class: 'dlg-form' },
      h('h3', null, 'Add your own'),
      h('p', { class: 'muted' }, `Missing one? Add it here. It goes into Unranked and travels with your share link once ranked.`),
      h('label', { class: 'field' }, 'Name', name),
      h('label', { class: 'field' }, 'Image link', image),
      h('div', { class: 'dlg-foot' },
        h('button', { class: 'btn', value: 'cancel', formnovalidate: true }, 'Cancel'),
        h('button', { class: 'btn primary', value: 'add' }, 'Add')));
    const res = await openDialog(form, { onOpen: () => name.focus() });
    const n = name.value.trim();
    if (res !== 'add' || !n) return;
    const c = { id: uid('c-'), name: n.slice(0, 80), image: resolveImage(image.value.trim(), location.href) };
    this.state.custom.push(c);
    this.items.set(c.id, this.customItem(c));
    this.save();
    this.renderPool();
    this.select(c.id);
  }

  async photoCredits() {
    const rows = this.cat.items.filter((i) => i.credit).map((i) => h('li', null,
      h('strong', null, i.name), h('br'),
      'Photo: ', i.credit.author, i.credit.license ? ` · ${i.credit.license}` : '',
      i.credit.url ? [' · ', h('a', { href: i.credit.url, target: '_blank', rel: 'noopener' }, 'source')] : null));
    const form = h('form', { method: 'dialog', class: 'dlg-form' },
      h('h3', null, 'Photo credits'),
      h('p', { class: 'muted' }, 'Photos are used under their licences, resized and cropped to fit the tiles. Tap "source" for the original and the full licence.'),
      h('ul', { class: 'credit-list' }, rows),
      h('div', { class: 'dlg-foot' }, h('button', { class: 'btn primary', value: 'cancel' }, 'Close')));
    await openDialog(form);
  }

  async deleteCustom(id) {
    this.state.custom = this.state.custom.filter((c) => c.id !== id);
    for (const t of this.state.tiers) t.items = t.items.filter((x) => x !== id);
    this.items.delete(id);
    this.select(null);
    this.save();
    this.renderTiers();
    this.renderPool();
  }

  async reset() {
    if (!this.rankedSet().size && this.state.tiers.length === this.cat.tiers.length) return toast('Nothing to reset yet.');
    const ok = await confirmDialog({
      title: 'Start over?',
      body: `Every ${this.cat.itemNoun.replace(/s$/, '')} goes back to Unranked and the rows go back to the defaults.`,
      ok: 'Reset',
      danger: true,
    });
    if (!ok) return;
    this.state.tiers = this.blankTiers();
    this.save();
    this.render();
  }

  async shareUrl() {
    const code = await encodeShare(this.toShare());
    return `${location.origin}${location.pathname}#/${this.cat.id}?s=${code}`;
  }

  async share() {
    if (!this.rankedSet().size) return toast('Rank a few first, then share.');
    const name = h('input', { value: this.state.author, maxlength: '30', autocomplete: 'off', placeholder: 'So your friend knows whose list it is' });
    const link = h('input', { readonly: true, class: 'link', 'aria-label': 'Share link' });
    const refresh = async () => {
      this.state.author = name.value.trim();
      storage.set('author', this.state.author);
      link.value = await this.shareUrl();
    };
    name.addEventListener('input', debounce(refresh, 200));
    link.addEventListener('focus', () => link.select());
    const copy = async () => {
      await refresh();
      try {
        await navigator.clipboard.writeText(link.value);
      } catch {
        link.select();
        document.execCommand('copy');
      }
      toast('Link copied. Send it to a friend!');
    };
    const native = typeof navigator.share === 'function'
      ? h('button', { type: 'button', class: 'btn', onclick: async () => {
        await refresh();
        navigator.share({ title: `${this.cat.title} tier list`, url: link.value }).catch(() => {});
      } }, 'Share…')
      : null;
    await refresh();
    const form = h('form', { method: 'dialog', class: 'dlg-form' },
      h('h3', null, 'Share your tier list'),
      h('p', { class: 'muted' }, 'The whole list lives in the link, so there is no sign-up. Your friend sees your ranking and can start their own.'),
      h('label', { class: 'field' }, 'Your name', name),
      h('label', { class: 'field' }, 'Link', link),
      h('div', { class: 'dlg-foot' },
        h('button', { class: 'btn', value: 'cancel' }, 'Close'),
        native,
        h('button', { type: 'button', class: 'btn primary', onclick: copy }, 'Copy link')));
    await openDialog(form);
  }

  async saveImage() {
    if (!this.rankedSet().size) return toast('Rank a few first.');
    const canvas = await renderImage({
      cat: this.cat,
      tiers: this.state.tiers,
      items: this.items,
      author: this.state.author,
      url: `${location.host}${location.pathname}`.replace(/\/$/, ''),
    });
    await imageDialog(canvas, `${this.cat.id}-tier-list.png`, `${this.cat.title} tier list`);
  }

  async leaveShared(adopt) {
    if (adopt) {
      const mine = storage.get(this.key);
      if (mine?.tiers?.some((t) => t.items?.length)) {
        const ok = await confirmDialog({
          title: 'Replace your list?',
          body: 'You already have a ranking for this list. Editing a copy replaces it.',
          ok: 'Replace mine',
          danger: true,
        });
        if (!ok) return;
      }
      this.state.author = storage.get('author') || '';
      this.readonly = false;
      this.save();
    } else {
      this.readonly = false;
      this.state = this.fromSaved(storage.get(this.key));
    }
    this.shareCode = null;
    history.replaceState(null, '', `#/${this.cat.id}`);
    this.render();
    window.scrollTo({ top: 0 });
  }
}
