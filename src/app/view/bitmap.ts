/** Pintura da placa (pixels) e contornos prontos para desenhar. */
import { S, getTrace } from '../state';
import { COL } from './canvas';

export const bmp = document.createElement('canvas');
const bctx = bmp.getContext('2d')!;
let dotsPath: Path2D | null = null, dotsFor: unknown = null;

// ---------- bitmap da placa ----------
/** Logo vetorial com contorno pronto: o corte é pintado pelo vetor (nítido), o bitmap só dá as outras cores. */
export let bmpVec = false;
export const thinBmp = document.createElement('canvas');
export let thinOn = false;
export function renderBitmap() {
  const g = S.g, r = S.res;
  if (!g || !r) return;
  if (bmp.width !== g.W || bmp.height !== g.H) { bmp.width = g.W; bmp.height = g.H; }
  const img = bctx.createImageData(g.W, g.H), d = img.data;
  const { Pf, labF, mainF, BAND } = r, { P0, gray } = g;
  const thin = S.view === 'edit' ? S.thin?.mask : undefined;
  bmpVec = !!(g.vec && S.tr && (S.view === 'edit' || S.view === 'silicone'));
  const holeEdit = bmpVec ? COL.plate : COL.hole, holeSil = bmpVec ? COL.surface : COL.silicone;
  for (let i = 0, o = 0; i < g.N; i++, o += 4) {
    let c: readonly number[];
    switch (S.view) {
      case 'original': d[o] = d[o + 1] = d[o + 2] = gray[i]; d[o + 3] = 255; continue;
      case 'cut': d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = 255; continue;
      case 'silicone': c = Pf[i] ? COL.surface : holeSil; break;
      default:
        if (thin && thin[i]) c = COL.thin;
        else if (Pf[i]) c = P0[i] || r.absorbed[i] ? (labF[i] === mainF ? COL.plate : COL.loose) : bmpVec ? COL.plate : COL.bridge;
        else c = BAND[i] && !bmpVec ? COL.ghost : holeEdit;
    }
    d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
  }
  bctx.putImageData(img, 0, 0);
  // pontos finos por cima do corte vetorial
  thinOn = bmpVec && !!thin && S.view === 'edit';
  if (thinOn) {
    if (thinBmp.width !== g.W || thinBmp.height !== g.H) { thinBmp.width = g.W; thinBmp.height = g.H; }
    const tc = thinBmp.getContext('2d')!, ti = tc.createImageData(g.W, g.H);
    for (let i = 0, o = 0; i < g.N; i++, o += 4) if (thin![i]) { ti.data[o] = COL.thin[0]; ti.data[o + 1] = COL.thin[1]; ti.data[o + 2] = COL.thin[2]; ti.data[o + 3] = 255; }
    tc.putImageData(ti, 0, 0);
  }
}

export function getDotsPath() {
  const g = S.g, r = S.res;
  if (!g || !r || !r.dots.length) return null;
  if (dotsFor !== r) {
    dotsFor = r;
    dotsPath = new Path2D();
    const rp = (S.doc.dots.d / 2) * g.ppm;
    for (let k = 0; k < r.dots.length; k += 2) {
      const x = r.dots[k] * g.ppm, y = r.dots[k + 1] * g.ppm;
      dotsPath.moveTo(x + rp, y);
      dotsPath.arc(x, y, rp, 0, Math.PI * 2);
    }
  }
  return dotsPath;
}
let bridgePath: Path2D | null = null, bridgeFor: unknown = null;
export function getBridgePath() {
  const t = S.tr;
  if (!t?.bridges) return null;
  if (bridgeFor !== t) {
    bridgeFor = t;
    bridgePath = new Path2D();
    for (const p of t.bridges) {
      bridgePath.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) bridgePath.lineTo(p[i], p[i + 1]);
      bridgePath.closePath();
    }
  }
  return bridgePath;
}
let tracePath: Path2D | null = null, traceFor: unknown = null;
export function getTracePath(force = true) {
  const t = force ? getTrace() : S.tr;
  if (!t) return null;
  if (traceFor !== t) {
    traceFor = t;
    tracePath = new Path2D();
    for (const p of t.loops) {
      tracePath.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) tracePath.lineTo(p[i], p[i + 1]);
      tracePath.closePath();
    }
  }
  return tracePath;
}
