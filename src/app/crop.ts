// Janela "Recortar": mostra o arquivo inteiro e deixa escolher só uma parte (outra versão do logo,
// sem textos de prova, marcas de corte etc.).
import { autoThreshold, cropBox, cropImage, sourceExtent, type Box } from '../core';
import { S, commit, rebuild } from './state';
import { $, toast } from './util';
import { fit } from './view';

let sel: Box | null = null; // frações 0..1
let view = { ox: 0, oy: 0, sc: 1, w: 0, h: 0 };
const art = document.createElement('canvas');

/** Desenha a origem inteira num canvas fora da tela (uma vez por abertura). */
function renderArt() {
  const s = S.src!;
  const e = sourceExtent(s);
  const W = e.x1 - e.x0, H = e.y1 - e.y0;
  const k = s.kind === 'vector' ? 2400 / Math.max(W, H) : Math.min(1, 2400 / Math.max(W, H));
  art.width = Math.max(1, Math.round(W * k));
  art.height = Math.max(1, Math.round(H * k));
  const x = art.getContext('2d')!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, art.width, art.height);
  if (s.kind === 'raster') {
    const id = new ImageData(s.img.width, s.img.height);
    for (let i = 0, o = 0; i < s.img.data.length; i++, o += 4) { id.data[o] = id.data[o + 1] = id.data[o + 2] = s.img.data[i]; id.data[o + 3] = 255; }
    const c = document.createElement('canvas');
    c.width = s.img.width; c.height = s.img.height;
    c.getContext('2d')!.putImageData(id, 0, 0);
    x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, art.width, art.height);
  } else {
    x.setTransform(k, 0, 0, k, -e.x0 * k, -e.y0 * k);
    for (const f of s.fills) {
      const p = new Path2D();
      for (const r of f.rings) { p.moveTo(r[0].x, r[0].y); for (let i = 1; i < r.length; i++) p.lineTo(r[i].x, r[i].y); p.closePath(); }
      const v = Math.round(f.lum);
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fill(p, f.evenOdd ? 'evenodd' : 'nonzero');
    }
  }
}

function draw() {
  const cv = $('cropCv') as HTMLCanvasElement;
  const box = cv.parentElement!.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const W = Math.round(box.width), H = Math.round(box.height);
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const x = cv.getContext('2d')!;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, W, H);
  const pad = 14, sc = Math.min((W - 2 * pad) / art.width, (H - 2 * pad) / art.height);
  view = { ox: (W - art.width * sc) / 2, oy: (H - art.height * sc) / 2, sc, w: art.width * sc, h: art.height * sc };
  x.imageSmoothingQuality = 'high';
  x.drawImage(art, view.ox, view.oy, view.w, view.h);
  x.strokeStyle = 'rgba(0,0,0,.25)';
  x.strokeRect(view.ox - 0.5, view.oy - 0.5, view.w + 1, view.h + 1);
  if (sel) {
    const r = { x: view.ox + sel.x0 * view.w, y: view.oy + sel.y0 * view.h, w: (sel.x1 - sel.x0) * view.w, h: (sel.y1 - sel.y0) * view.h };
    x.fillStyle = 'rgba(10,14,20,.45)';
    x.beginPath();
    x.rect(view.ox, view.oy, view.w, view.h);
    x.rect(r.x, r.y, r.w, r.h);
    x.fill('evenodd');
    x.strokeStyle = '#2457d6';
    x.lineWidth = 2;
    x.setLineDash([6, 4]);
    x.strokeRect(r.x, r.y, r.w, r.h);
    x.setLineDash([]);
  }
  ($('cropUse') as HTMLButtonElement).disabled = !sel;
}

export function openCrop() {
  if (!S.src) return;
  renderArt();
  sel = S.doc.crop ? { ...S.doc.crop } : null;
  $('cropModal').hidden = false;
  draw();
}
const close = () => { $('cropModal').hidden = true; };

function apply(c: Box | null) {
  commit();
  S.doc.crop = c;
  // imagem: limite automático recalculado só na parte usada (o resto da página não conta mais)
  if (S.src?.kind === 'raster') {
    const cb = cropBox(S.src, c);
    const a = autoThreshold(cb ? cropImage(S.src.img, cb) : S.src.img);
    S.doc.threshold = a.threshold;
    S.doc.invert = a.invert;
  }
  rebuild(true);
  fit();
  close();
  toast(c ? 'Usando só a parte escolhida do arquivo. Ctrl+Z desfaz.' : 'Usando o arquivo inteiro');
}

export function bindCrop() {
  $('cropBtn').addEventListener('click', openCrop);
  $('cropCancel').addEventListener('click', close);
  $('cropAll').addEventListener('click', () => apply(null));
  $('cropUse').addEventListener('click', () => { if (sel) apply(sel); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('cropModal').hidden) close(); });
  const cv = $('cropCv') as HTMLCanvasElement;
  let start: { x: number; y: number } | null = null;
  const frac = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left - view.ox) / view.w)), y: Math.min(1, Math.max(0, (e.clientY - r.top - view.oy) / view.h)) };
  };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); start = frac(e); sel = null; draw(); });
  cv.addEventListener('pointermove', (e) => {
    if (!start) return;
    const p = frac(e);
    sel = { x0: Math.min(start.x, p.x), y0: Math.min(start.y, p.y), x1: Math.max(start.x, p.x), y1: Math.max(start.y, p.y) };
    draw();
  });
  cv.addEventListener('pointerup', () => {
    start = null;
    // clique sem arrastar não vale como recorte
    if (sel && ((sel.x1 - sel.x0) * view.w < 6 || (sel.y1 - sel.y0) * view.h < 6)) sel = null;
    draw();
  });
  new ResizeObserver(() => { if (!$('cropModal').hidden) draw(); }).observe($('cropBox'));
}
