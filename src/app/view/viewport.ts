/** Zoom, enquadramento, aba e ferramenta ativas. */
import { S, requestBitmap, requestDraw, type Tool, type View } from '../state';
import { V, cv, work } from './canvas';

// ---------- vista ----------
export function fit() {
  const g = S.g;
  if (!g || !V.cw) return;
  const top = 56, bottom = 40, side = 44;
  const s = Math.min((V.cw - side * 2) / g.W, (V.ch - top - bottom - 20) / g.H);
  V.scale = Math.max(0.02, s);
  V.ox = (V.cw - g.W * V.scale) / 2;
  V.oy = top + 10 + (V.ch - top - bottom - 20 - g.H * V.scale) / 2;
  requestDraw();
}
export function zoomAt(sx: number, sy: number, f: number) {
  const ns = Math.min(80, Math.max(0.02, V.scale * f));
  const gx = (sx - V.ox) / V.scale, gy = (sy - V.oy) / V.scale;
  V.scale = ns;
  V.ox = sx - gx * ns;
  V.oy = sy - gy * ns;
  V.autoFit = false;
  requestDraw();
}
new ResizeObserver(() => {
  const r = work.getBoundingClientRect();
  V.dpr = window.devicePixelRatio || 1;
  V.cw = r.width;
  V.ch = r.height;
  cv.width = Math.round(V.cw * V.dpr);
  cv.height = Math.round(V.ch * V.dpr);
  if (V.autoFit) fit(); else requestDraw();
}).observe(work);

export function setView(v: View) {
  S.view = v;
  work.dataset.view = v;
  document.querySelectorAll<HTMLElement>('.views button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  requestBitmap();
}
export function setTool(t: Tool) {
  S.tool = t;
  document.querySelectorAll<HTMLElement>('.tb[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  if (t !== 'pan' && S.view !== 'edit') setView('edit');
  cv.style.cursor = t === 'line' || t === 'bridge' ? 'crosshair' : t === 'toggle' ? 'cell' : t === 'pan' ? 'grab' : 'default';
}

/** Centraliza e aproxima um trecho da placa (mm). */
export function focusMm(x: number, y: number, w: number, h: number) {
  const g = S.g;
  if (!g) return;
  const s = Math.min(V.cw / ((w + 16) * g.ppm), V.ch / ((h + 16) * g.ppm), 40);
  V.scale = Math.max(V.scale, Math.min(s, (V.cw / (g.W)) * 8));
  V.ox = V.cw / 2 - (x + w / 2) * g.ppm * V.scale;
  V.oy = V.ch / 2 - (y + h / 2) * g.ppm * V.scale;
  V.autoFit = false;
  if (S.view !== 'edit') setView('edit');
  requestDraw();
}
