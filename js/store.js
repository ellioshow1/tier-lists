// Loading list definitions, saving progress, and packing tier lists into share links.
import { validColor } from './ui.js';

// Every app on ellioshow1.github.io shares one localStorage, so keep a unique prefix.
const PREFIX = 'tierLists.v1.';

export const storage = {
  get(key) {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* private mode / storage full: the list still works, it just won't persist */
    }
  },
};

export const DEFAULT_TIERS = [
  { label: 'S', color: '#ff7f7f' },
  { label: 'A', color: '#ffbf7f' },
  { label: 'B', color: '#ffdf7f' },
  { label: 'C', color: '#ffff7f' },
  { label: 'D', color: '#bfff7f' },
  { label: 'F', color: '#7fbfff' },
];

const CATEGORY_DIR = new URL('../categories/', import.meta.url);
const cache = new Map();

export async function loadRegistry() {
  const res = await fetch(new URL('index.json', CATEGORY_DIR), { cache: 'no-cache' });
  if (!res.ok) throw new Error('Could not load the list index');
  const { lists = [] } = await res.json();
  const cats = await Promise.all(lists.map((id) => loadCategory(id).catch(() => null)));
  return cats.filter(Boolean);
}

export async function loadCategory(id) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('That list does not exist');
  if (cache.has(id)) return cache.get(id);
  const res = await fetch(new URL(`${id}.json`, CATEGORY_DIR), { cache: 'no-cache' });
  if (!res.ok) throw new Error('That list does not exist');
  const cat = normalise(await res.json(), id);
  cache.set(id, cat);
  return cat;
}

export function resolveImage(src, base = CATEGORY_DIR) {
  if (!src) return '';
  try {
    const u = new URL(src, base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

function normaliseCredit(c) {
  if (!c || typeof c !== 'object') return null;
  const url = resolveImage(c.url);
  return { author: String(c.author || 'Unknown'), license: String(c.license || ''), url };
}

function normalise(raw, id) {
  const colors = raw.colors || {};
  const colorBy = raw.colorBy || null;
  const seen = new Set();
  const items = [];
  for (const it of raw.items || []) {
    if (!it || it.id == null || seen.has(String(it.id))) continue;
    seen.add(String(it.id));
    const tags = it.tags || {};
    const name = String(it.name ?? it.label ?? it.id);
    items.push({
      id: String(it.id),
      name,
      label: it.label != null ? String(it.label) : it.image ? '' : name,
      subtitle: it.subtitle ? String(it.subtitle) : '',
      badge: it.badge ? String(it.badge) : '',
      image: resolveImage(it.image),
      credit: normaliseCredit(it.credit),
      color: validColor(it.color || (colorBy && colors[tags[colorBy]]), '#9aa1ad'),
      tags,
    });
  }
  const tiers = Array.isArray(raw.tiers) && raw.tiers.length ? raw.tiers : DEFAULT_TIERS;
  return {
    id,
    title: String(raw.title || id),
    emoji: raw.emoji || '⭐',
    description: raw.description || '',
    itemNoun: raw.itemNoun || 'items',
    credits: raw.credits || '',
    // "background": photo sits behind the tile text. "cover" (default): photo fills the tile with a caption.
    imageStyle: raw.imageStyle === 'background' ? 'background' : 'cover',
    filters: (raw.filters || []).filter((f) => f && f.key),
    tiers: tiers.map((t) => ({ label: String(t.label ?? ''), color: validColor(t.color) })),
    items,
  };
}

// ---- share links: JSON -> deflate -> base64url ----

function toB64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodeShare(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') {
    try {
      return 'z' + toB64url(await pipe(bytes, new CompressionStream('deflate-raw')));
    } catch {
      /* fall through to uncompressed */
    }
  }
  return 'j' + toB64url(bytes);
}

export async function decodeShare(code) {
  if (!code || code.length > 30000) throw new Error('bad link');
  let bytes = fromB64url(code.slice(1));
  if (code[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (code[0] !== 'j') throw new Error('bad link');
  return JSON.parse(new TextDecoder().decode(bytes));
}
