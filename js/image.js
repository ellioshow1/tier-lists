// Draws a tier list onto a canvas so it can be saved or shared as a PNG.
import { h, textOn, openDialog, toast } from './ui.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function fit(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  while (text.length > 1 && g.measureText(text + '…').width > maxW) text = text.slice(0, -1);
  return text.trimEnd() + '…';
}

function wrap(g, text, maxW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (!cur || g.measureText(test).width <= maxW) cur = test;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = fit(g, lines.slice(maxLines - 1).join(' ') + '…', maxW).replace(/……$/, '…');
    return kept;
  }
  return lines.map((l) => fit(g, l, maxW));
}

function drawCover(g, img, x, y, w, hgt) {
  const s = Math.max(w / img.width, hgt / img.height);
  g.drawImage(img, x + (w - img.width * s) / 2, y + (hgt - img.height * s) / 2, img.width * s, img.height * s);
}

// Photo behind the text: darkened towards the bottom, badge as a pill, name and subtitle at the bottom.
function drawBackdropTile(g, it, x, y, w, hgt, img) {
  drawCover(g, img, x, y, w, hgt);
  const grad = g.createLinearGradient(0, y, 0, y + hgt);
  grad.addColorStop(0, 'rgba(10,11,14,.25)');
  grad.addColorStop(0.35, 'rgba(10,11,14,.15)');
  grad.addColorStop(1, 'rgba(10,11,14,.92)');
  g.fillStyle = grad;
  g.fillRect(x, y, w, hgt);
  g.fillStyle = it.color;
  g.fillRect(x, y, w, 3);
  if (it.badge) {
    g.font = `800 9px ${FONT}`;
    const t = fit(g, it.badge.toUpperCase(), w - 22);
    const bw = g.measureText(t).width + 10;
    g.fillStyle = 'rgba(8,9,12,.78)';
    rr(g, x + 5, y + 7, bw, 15, 4);
    g.fill();
    g.fillStyle = it.color;
    g.fillText(t, x + 10, y + 18);
  }
  const hasSub = it.subtitle && it.subtitle !== it.label;
  g.font = `700 13px ${FONT}`;
  const lines = wrap(g, it.label, w - 14, 2);
  let ty = y + hgt - (hasSub ? 21 : 9) - (lines.length - 1) * 15;
  g.shadowColor = 'rgba(0,0,0,.8)';
  g.shadowBlur = 3;
  g.fillStyle = '#ffffff';
  for (const line of lines) {
    g.fillText(line, x + 7, ty);
    ty += 15;
  }
  if (hasSub) {
    g.font = `500 10.5px ${FONT}`;
    g.fillStyle = '#d9dce3';
    g.fillText(fit(g, it.subtitle, w - 14), x + 7, y + hgt - 8);
  }
  g.shadowBlur = 0;
}

function drawTile(g, it, x, y, w, hgt, img, imageStyle) {
  g.save();
  rr(g, x, y, w, hgt, 8);
  g.clip();
  g.fillStyle = '#23262e';
  g.fillRect(x, y, w, hgt);
  if (img && imageStyle === 'background') {
    drawBackdropTile(g, it, x, y, w, hgt, img);
  } else if (img) {
    drawCover(g, img, x, y, w, hgt);
    if (it.label) {
      const grad = g.createLinearGradient(0, y + hgt - 30, 0, y + hgt);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,.85)');
      g.fillStyle = grad;
      g.fillRect(x, y + hgt - 30, w, 30);
      g.fillStyle = '#fff';
      g.font = `700 11px ${FONT}`;
      g.fillText(fit(g, it.label, w - 12), x + 6, y + hgt - 7);
    }
  } else {
    const grad = g.createLinearGradient(0, y, 0, y + hgt);
    grad.addColorStop(0, it.color + '40');
    grad.addColorStop(1, it.color + '0a');
    g.fillStyle = grad;
    g.fillRect(x, y, w, hgt);
    g.fillStyle = it.color;
    g.fillRect(x, y, w, 3);
    let ty = y + 17;
    if (it.badge) {
      g.font = `800 9.5px ${FONT}`;
      g.fillStyle = it.color;
      g.fillText(fit(g, it.badge.toUpperCase(), w - 14), x + 7, ty);
      ty += 15;
    }
    g.font = `700 13px ${FONT}`;
    g.fillStyle = '#f1f3f7';
    const hasSub = it.subtitle && it.subtitle !== it.label;
    for (const line of wrap(g, it.label, w - 14, hasSub ? 2 : 3)) {
      g.fillText(line, x + 7, ty);
      ty += 15;
    }
    if (hasSub) {
      g.font = `500 10.5px ${FONT}`;
      g.fillStyle = '#9aa1ad';
      g.fillText(fit(g, it.subtitle, w - 14), x + 7, y + hgt - 8);
    }
  }
  g.restore();
}

export async function renderImage({ cat, tiers, items, author, url }) {
  const S = 2;
  const W = 1200;
  const pad = 28;
  const labelW = 116;
  const gap = 6;
  const tileW = 130;
  const tileH = 82;
  const areaW = W - pad * 2 - labelW;
  const cols = Math.max(1, Math.floor((areaW - gap) / (tileW + gap)));
  const headerH = 96;
  const footerH = 48;
  const rowH = tiers.map((t) => Math.max(1, Math.ceil(t.items.length / cols)) * (tileH + gap) + gap);
  const H = headerH + rowH.reduce((a, b) => a + b, 0) + footerH;

  const imgs = new Map();
  await Promise.all(tiers.flatMap((t) => t.items).map((id) => items.get(id)).filter((it) => it?.image)
    .map((it) => loadImage(it.image).then((img) => imgs.set(it.id, img)).catch(() => {})));

  const canvas = document.createElement('canvas');
  canvas.width = W * S;
  canvas.height = H * S;
  const g = canvas.getContext('2d');
  g.scale(S, S);
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#0f1014';
  g.fillRect(0, 0, W, H);

  g.fillStyle = '#f1f3f7';
  g.font = `800 30px ${FONT}`;
  g.fillText(`${cat.emoji} ${cat.title} tier list`, pad, pad + 30);
  g.font = `500 16px ${FONT}`;
  g.fillStyle = '#9aa1ad';
  const date = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
  g.fillText(author ? `by ${author} · ${date}` : date, pad, pad + 56);

  let y = headerH;
  g.save();
  rr(g, pad, y, W - pad * 2, H - headerH - footerH, 10);
  g.clip();
  tiers.forEach((t, i) => {
    const rh = rowH[i];
    g.fillStyle = t.color;
    g.fillRect(pad, y, labelW, rh);
    g.fillStyle = textOn(t.color);
    const big = t.label.length <= 3;
    g.font = `800 ${big ? 30 : 15}px ${FONT}`;
    const lines = wrap(g, t.label || ' ', labelW - 16, 4);
    const lh = big ? 32 : 18;
    let ly = y + rh / 2 - ((lines.length - 1) * lh) / 2 + (big ? 11 : 5);
    g.textAlign = 'center';
    for (const l of lines) {
      g.fillText(l, pad + labelW / 2, ly);
      ly += lh;
    }
    g.textAlign = 'left';
    g.fillStyle = '#1a1c22';
    g.fillRect(pad + labelW, y, areaW, rh);
    t.items.forEach((id, j) => {
      const it = items.get(id);
      if (!it) return;
      const cx = pad + labelW + gap + (j % cols) * (tileW + gap);
      const cy = y + gap + Math.floor(j / cols) * (tileH + gap);
      drawTile(g, it, cx, cy, tileW, tileH, imgs.get(id), cat.imageStyle);
    });
    g.fillStyle = '#0b0b0e';
    g.fillRect(pad, y + rh - 1, W - pad * 2, 1);
    y += rh;
  });
  g.restore();

  g.font = `500 13px ${FONT}`;
  g.fillStyle = '#6b7280';
  g.fillText(`Make your own at ${url}`, pad, H - 18);
  return canvas;
}

// Shows the finished image with Save / Share buttons (a fresh tap keeps mobile share sheets happy).
export async function imageDialog(canvas, filename, title) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) return toast('Could not make the image, sorry.');
  const url = URL.createObjectURL(blob);
  const file = new File([blob], filename, { type: 'image/png' });
  const canShareFile = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const form = h('form', { method: 'dialog', class: 'dlg-form dlg-wide' },
    h('h3', null, 'Your tier list image'),
    h('img', { class: 'export-preview', src: url, alt: title }),
    h('div', { class: 'dlg-foot' },
      h('button', { class: 'btn', value: 'cancel' }, 'Close'),
      canShareFile ? h('button', { type: 'button', class: 'btn', onclick: () => navigator.share({ files: [file], title }).catch(() => {}) }, 'Share…') : null,
      h('a', { class: 'btn primary', href: url, download: filename }, 'Download PNG')));
  await openDialog(form);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
