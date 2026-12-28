/** Prévia e simulação da ordem do corte. */
import type { Gcode } from '../../core';
import { $ } from '../util';

let prevGc: Gcode | null = null;
let travel = false;
let simRaf = 0;

/** Mostra o caminho `gc`; `showTravel` desenha também os deslocamentos sem corte. */
export function setPreview(gc: Gcode, showTravel: boolean) {
  stopSim();
  prevGc = gc;
  travel = showTravel;
  requestAnimationFrame(() => drawCutPreview());
}

function drawCutPreview(progress = 1) {
  const gc = prevGc;
  const cv = $('exPrev') as HTMLCanvasElement;
  if (!gc) return;
  const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const c = cv.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const pad = 10, sc = Math.min((W - 2 * pad) / gc.w, (H - 2 * pad) / gc.h);
  const ox = (W - gc.w * sc) / 2, oy = (H + gc.h * sc) / 2;
  const P = (p: [number, number]) => [ox + p[0] * sc, oy - p[1] * sc] as const;
  c.fillStyle = '#f3f2ee';
  c.fillRect(ox, oy - gc.h * sc, gc.w * sc, gc.h * sc);
  // comprimento total para a simulação
  const segLen = (pts: [number, number][]) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };
  const total = gc.path.reduce((s, m) => s + segLen(m.pts), 0);
  let left = total * progress;
  let head: readonly [number, number] | null = null;
  for (const m of gc.path) {
    if (left <= 0) break;
    c.beginPath();
    let [x0, y0] = P(m.pts[0]);
    c.moveTo(x0, y0);
    for (let i = 1; i < m.pts.length && left > 0; i++) {
      const a = m.pts[i - 1], b = m.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = Math.min(1, left / (l || 1));
      const [x, y] = P([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      c.lineTo(x, y);
      left -= l;
      head = [x, y];
      [x0, y0] = [x, y];
    }
    if (m.cut) { c.setLineDash([]); c.strokeStyle = '#d6241b'; c.lineWidth = 1; c.stroke(); }
    else if (travel) { c.setLineDash([3, 3]); c.strokeStyle = 'rgba(70,80,95,.45)'; c.lineWidth = 0.8; c.stroke(); }
  }
  c.setLineDash([]);
  if (head && progress < 1) { c.fillStyle = '#f0a514'; c.beginPath(); c.arc(head[0], head[1], 4, 0, Math.PI * 2); c.fill(); }
}
export function stopSim() { cancelAnimationFrame(simRaf); simRaf = 0; $('exSim').textContent = '▶ Simular corte'; }
export function simulate() {
  if (simRaf) { stopSim(); drawCutPreview(); return; }
  const t0 = performance.now(), dur = 6000;
  $('exSim').textContent = '■ Parar';
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / dur);
    drawCutPreview(k);
    if (k < 1) simRaf = requestAnimationFrame(step); else stopSim();
  };
  simRaf = requestAnimationFrame(step);
}
