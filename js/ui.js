// Small DOM + UI helpers shared by every view.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function uid(prefix = '') {
  return prefix + Math.random().toString(36).slice(2, 9);
}

export function validColor(c, fallback = '#d4d4d8') {
  return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : fallback;
}

// Readable text colour (near-black or white) for a hex background.
export function textOn(hex) {
  const n = parseInt(validColor(hex).slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? '#141414' : '#ffffff';
}

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

const dlg = () => document.getElementById('dlg');

// Opens the shared <dialog> with `content`; resolves with the button value
// that closed it ('' / 'cancel' when dismissed).
export function openDialog(content, { onOpen } = {}) {
  const d = dlg();
  if (d.open) d.close('cancel');
  d.replaceChildren(content);
  d.returnValue = '';
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue), { once: true });
    d.showModal();
    onOpen?.();
  });
}

export function closeDialog(value) {
  const d = dlg();
  if (d.open) d.close(value);
}

export async function confirmDialog({ title, body, ok = 'OK', danger = false }) {
  const form = h('form', { method: 'dialog', class: 'dlg-form' },
    h('h3', null, title),
    body ? h('p', { class: 'muted' }, body) : null,
    h('div', { class: 'dlg-foot' },
      h('button', { class: 'btn', value: 'cancel' }, 'Cancel'),
      h('button', { class: 'btn ' + (danger ? 'danger-solid' : 'primary'), value: 'ok' }, ok),
    ),
  );
  return (await openDialog(form)) === 'ok';
}

// Click on the backdrop closes the dialog.
document.addEventListener('click', (e) => {
  const d = dlg();
  if (d && e.target === d) d.close('cancel');
});
