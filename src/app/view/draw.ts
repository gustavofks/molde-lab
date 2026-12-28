/** Desenho da mesa: placa, cotas, linhas e filetes. */
import { lineSegment, plateDRange, type FreeBridge } from '../../core';
import { S } from '../state';
import { $, fmt } from '../util';
import { bmp, bmpVec, getBridgePath, getDotsPath, getTracePath, thinBmp, thinOn } from './bitmap';
import { COL, V, css, ctx, rgb, toScreen } from './canvas';
import { bridgeInfo } from './edit';
import { I } from './interaction';

function platePath(c: CanvasRenderingContext2D) {
  const g = S.g!;
  const r = Math.min(S.doc.cornerMm * g.ppm, g.W / 2, g.H / 2);
  c.beginPath();
  if (c.roundRect && r > 0) c.roundRect(0, 0, g.W, g.H, r); else c.rect(0, 0, g.W, g.H);
}
const cutStroke = () => (S.doc.color === '#000000' ? '#111' : S.doc.color === '#0000FF' ? '#1f3fe0' : '#e0261b');

function bridgeCorners(b: { x1: number; y1: number; x2: number; y2: number; w: number }) {
  const dx = b.x2 - b.x1, dy = b.y2 - b.y1, l = Math.hypot(dx, dy) || 1e-9;
  const nx = (-dy / l) * (b.w / 2), ny = (dx / l) * (b.w / 2);
  return [toScreen(b.x1 + nx, b.y1 + ny), toScreen(b.x2 + nx, b.y2 + ny), toScreen(b.x2 - nx, b.y2 - ny), toScreen(b.x1 - nx, b.y1 - ny)];
}
function pill(text: string, x: number, y: number) {
  ctx.font = `600 11px ${css.mono}`;
  const tw = ctx.measureText(text).width;
  x = Math.min(Math.max(x, 6 + tw / 2), V.cw - 6 - tw / 2);
  y = Math.min(Math.max(y, 60), V.ch - 50);
  ctx.fillStyle = css.accent;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x - tw / 2 - 6, y - 10, tw + 12, 20, 5); else ctx.rect(x - tw / 2 - 6, y - 10, tw + 12, 20);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

/** Grade da mesa em mm (como a mesa do laser), alinhada ao canto da placa: 10 mm fina, 50 mm forte. */
function drawDeskGrid(pxPerMm: number) {
  const { cw, ch } = V;
  const lines = (stepMm: number, color: string) => {
    const step = stepMm * pxPerMm;
    if (step < 7) return false;
    ctx.beginPath();
    for (let x = ((V.ox % step) + step) % step; x < cw; x += step) { const X = Math.round(x) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, ch); }
    for (let y = ((V.oy % step) + step) % step; y < ch; y += step) { const Y = Math.round(y) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(cw, Y); }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
    return true;
  };
  lines(10, css.grid);
  lines(50, css.gridStrong);
}

export function draw() {
  const { dpr, cw, ch } = V;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css.desk;
  ctx.fillRect(0, 0, cw, ch);
  const g = S.g;
  if (!g || !S.res) return;
  const sc = V.scale;
  drawDeskGrid(g.ppm * sc);
  ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * V.ox, dpr * V.oy);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.28)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  platePath(ctx);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.restore();
  ctx.save();
  platePath(ctx);
  ctx.clip();
  ctx.imageSmoothingEnabled = sc < 2;
  ctx.drawImage(bmp, 0, 0);
  // logo vetorial: o corte vem do contorno real (nítido em qualquer zoom)
  const vtp = bmpVec ? getTracePath(false) : null;
  if (vtp) {
    const bp = S.view === 'edit' ? getBridgePath() : null;
    if (bp) { ctx.fillStyle = rgb(COL.bridge); ctx.fill(bp, 'nonzero'); }
    ctx.fillStyle = rgb(S.view === 'silicone' ? COL.silicone : COL.hole);
    ctx.fill(vtp, 'evenodd');
    if (thinOn) ctx.drawImage(thinBmp, 0, 0);
  }
  const dp = S.view !== 'original' ? getDotsPath() : null;
  if (dp) {
    if (S.view === 'cut') { ctx.lineWidth = 1.2 / sc; ctx.strokeStyle = cutStroke(); ctx.stroke(dp); }
    else { ctx.fillStyle = rgb(S.view === 'silicone' ? COL.silicone : COL.hole); ctx.fill(dp); }
  }
  ctx.restore();
  if (S.view === 'cut') {
    const tp = getTracePath();
    ctx.lineWidth = 1.2 / sc;
    ctx.strokeStyle = cutStroke();
    if (tp) ctx.stroke(tp);
    if (S.doc.outline) { platePath(ctx); ctx.stroke(); }
  }

  // cotas
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sx0 = V.ox, sy0 = V.oy, sx1 = V.ox + g.W * sc, sy1 = V.oy + g.H * sc;
  ctx.fillStyle = css.muted;
  ctx.strokeStyle = css.muted;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.8;
  ctx.font = `500 11px ${css.mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.beginPath();
  ctx.moveTo(sx0, sy0 - 10); ctx.lineTo(sx1, sy0 - 10);
  ctx.moveTo(sx0, sy0 - 14); ctx.lineTo(sx0, sy0 - 6);
  ctx.moveTo(sx1, sy0 - 14); ctx.lineTo(sx1, sy0 - 6);
  ctx.moveTo(sx0 - 10, sy0); ctx.lineTo(sx0 - 10, sy1);
  ctx.stroke();
  ctx.fillText(`${fmt(g.W / g.ppm)} mm`, (sx0 + sx1) / 2, sy0 - 13);
  ctx.save();
  ctx.translate(sx0 - 13, (sy0 + sy1) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`${fmt(g.H / g.ppm)} mm`, 0, 0);
  ctx.restore();
  ctx.globalAlpha = 1;

  if (S.view === 'edit') { drawThinRings(); drawLines(); drawBridges(); }
  $('zoomPct').textContent = Math.round(((sc * g.ppm) / 3.78) * 100) + '%';
}

/** Anel em volta de cada ponto fino (eles somem no zoom de placa inteira). */
function drawThinRings() {
  const t = S.thin;
  if (!t?.spots.length) return;
  ctx.strokeStyle = rgb(COL.thin);
  ctx.lineWidth = 2;
  for (const sp of t.spots) {
    const [x, y] = toScreen(sp.x + sp.w / 2, sp.y + sp.h / 2);
    const r = Math.max(12, (Math.hypot(sp.w, sp.h) / 2) * S.g!.ppm * V.scale + 6);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

const isSel = (kind: 'line' | 'bridge', id: number) => S.sel?.kind === kind && S.sel.id === id;
const isHover = (kind: 'line' | 'bridge', id: number) => S.hover?.kind === kind && S.hover.id === id;

function drawLines() {
  const g = S.g!, sc = V.scale;
  const [pmin] = plateDRange(g, S.doc.angle);
  const toS = (x: number, y: number): [number, number] => [V.ox + x * sc, V.oy + y * sc];
  for (const l of S.doc.lines) {
    const sg = lineSegment(g, S.doc.angle, l.d);
    if (!sg) continue;
    const sel = isSel('line', l.id), hov = isHover('line', l.id);
    const half = (l.t / 2) * g.ppm;
    ctx.strokeStyle = css.accent;
    if (sel || hov) {
      ctx.globalAlpha = sel ? 1 : 0.7;
      ctx.lineWidth = sel ? 1.5 : 1;
      for (const s of [-1, 1]) {
        const [a, b] = toS(sg.x1 + sg.nx * half * s, sg.y1 + sg.ny * half * s);
        const [c, d] = toS(sg.x2 + sg.nx * half * s, sg.y2 + sg.ny * half * s);
        ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
      }
    } else {
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      const [a, b] = toS(sg.x1, sg.y1), [c, d] = toS(sg.x2, sg.y2);
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
    const [h1x, h1y] = toS(sg.x1, sg.y1), [h2x, h2y] = toS(sg.x2, sg.y2);
    const ex = sg.ux * 30, ey = sg.uy * 30; // fora da cota de altura/largura
    for (const [hx, hy] of [[h1x - ex, h1y - ey], [h2x + ex, h2y + ey]]) {
      ctx.beginPath();
      ctx.arc(hx, hy, sel ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = sel ? css.accent : css.desk;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = css.accent;
      ctx.stroke();
    }
    if (sel || hov) pill(`${fmt(l.d - pmin)} mm · ${fmt(l.t)} mm`, h2x + ex * 1.9, h2y + ey * 1.9);
  }
}

function drawBridges() {
  const list: { b: { x1: number; y1: number; x2: number; y2: number; w: number }; id: number; draft?: boolean }[] =
    S.doc.bridges.map((b) => ({ b, id: b.id }));
  const dg = I.drag;
  if (dg?.type === 'bdraw' && dg.moved) list.push({ b: { ...dg, w: S.doc.thick }, id: -1, draft: true });
  for (const { b, id, draft } of list) {
    const sel = isSel('bridge', id), hov = isHover('bridge', id);
    const cs = bridgeCorners(b);
    ctx.beginPath();
    ctx.moveTo(cs[0][0], cs[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(cs[i][0], cs[i][1]);
    ctx.closePath();
    ctx.strokeStyle = css.accent;
    ctx.lineWidth = sel ? 1.5 : 1;
    ctx.globalAlpha = sel || draft ? 1 : hov ? 0.8 : 0.45;
    if (draft) { ctx.setLineDash([4, 3]); ctx.fillStyle = 'rgba(240,165,20,.45)'; ctx.fill(); }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    if (sel) {
      const p1 = toScreen(b.x1, b.y1), p2 = toScreen(b.x2, b.y2);
      for (const [hx, hy] of [p1, p2]) {
        ctx.beginPath();
        ctx.arc(hx, hy, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = css.accent;
        ctx.stroke();
      }
    }
    if (sel || draft) {
      const fb = b as FreeBridge;
      const { len, ang } = bridgeInfo(fb);
      const [mx, my] = toScreen((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
      pill(`${fmt(len)} × ${fmt(b.w)} mm · ${Math.round(ang)}°`, mx, my - 26);
    }
  }
}
