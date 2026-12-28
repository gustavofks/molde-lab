import type { Grid } from './grid';
import { label } from './label';
import { normal } from './lines';
import { computeDots } from './dots';
import { thinPart } from './thin';
import type { Doc, FreeBridge } from './types';

/** Resultado do cálculo: placa final pronta para desenhar e exportar. */
export interface Result {
  /** 1 = PVC na placa final */
  Pf: Uint8Array;
  labF: Int32Array;
  mainF: number;
  /** peças que ainda caem */
  loose: number;
  /** pixels de corte cobertos por alguma linha (candidatos a filete) */
  F: Uint8Array;
  /** pixels dentro de alguma faixa de linha */
  BAND: Uint8Array;
  /** rótulo do trecho de filete de cada pixel de F */
  segLab: Int32Array;
  /** 1 = trecho vira filete */
  segKeep: Uint8Array;
  nFiletes: number;
  slivers: number;
  /** corte que virou PVC por limpeza (lascas e fiapos): não é filete */
  absorbed: Uint8Array;
  /** centros das bolinhas em mm: [x0, y0, x1, y1, ...] */
  dots: number[];
}

/** Procura o trecho de filete mais perto de (px, py) num raio de `r` pixels. -1 se nenhum. */
export function findSeg(g: Grid, res: Pick<Result, 'F' | 'segLab'>, px: number, py: number, r: number): number {
  px = Math.round(px);
  py = Math.round(py);
  for (let rr = 0; rr <= r; rr++) {
    for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= g.W || y >= g.H) continue;
      const i = y * g.W + x;
      if (res.F[i]) return res.segLab[i];
    }
  }
  return -1;
}

/** Marca com 1 em `out` os pixels cobertos pelo filete livre `b` (retângulo de pontas retas). */
export function stampFreeBridge(g: Grid, b: FreeBridge, out: Uint8Array): void {
  const p = g.ppm;
  const x1 = b.x1 * p, y1 = b.y1 * p, x2 = b.x2 * p, y2 = b.y2 * p;
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  const half = Math.max(0.5, (b.w * p) / 2);
  if (len < 1e-6) return;
  const ext = 0.5 / len;
  const pad = half + 2;
  const xa = Math.max(0, Math.floor(Math.min(x1, x2) - pad)), xb = Math.min(g.W - 1, Math.ceil(Math.max(x1, x2) + pad));
  const ya = Math.max(0, Math.floor(Math.min(y1, y2) - pad)), yb = Math.min(g.H - 1, Math.ceil(Math.max(y1, y2) + pad));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5 - x1, py = y + 0.5 - y1;
      const t = (px * dx + py * dy) / (len * len);
      if (t < -ext || t > 1 + ext) continue;
      if (Math.abs(px * dy - py * dx) / len <= half) out[y * g.W + x] = 1;
    }
  }
}

/** Distância (mm) do ponto ao eixo do filete livre. */
export function bridgeDistance(b: FreeBridge, x: number, y: number): number {
  const dx = b.x2 - b.x1, dy = b.y2 - b.y1, l2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - b.x1) * dx + (y - b.y1) * dy) / l2));
  return Math.hypot(x - (b.x1 + t * dx), y - (b.y1 + t * dy));
}

/**
 * Cria um filete livre que atravessa o traço do desenho no ponto (gx, gy) (pixels),
 * pelo caminho mais curto (horizontal, vertical ou diagonal). Retorna null se não achar.
 */
export function autoBridgeAt(g: Grid, gx: number, gy: number, w: number, id: number): FreeBridge | null {
  let x = Math.round(gx), y = Math.round(gy);
  const inside = (a: number, b: number) => a >= 0 && b >= 0 && a < g.W && b < g.H;
  if (!inside(x, y)) return null;
  if (!g.L[y * g.W + x]) {
    let found = false;
    for (let r = 1; r <= 6 && !found; r++) for (let dy = -r; dy <= r && !found; dy++) for (let dx = -r; dx <= r; dx++) {
      if (inside(x + dx, y + dy) && g.L[(y + dy) * g.W + x + dx]) { x += dx; y += dy; found = true; break; }
    }
    if (!found) return null;
  }
  const maxSteps = Math.round(60 * g.ppm);
  const axes: [number, number][] = [[1, 0], [0, 1], [1, 1], [1, -1]];
  let best: { tot: number; a: [number, number]; b: [number, number]; dir: [number, number] } | null = null;
  for (const [ax, ay] of axes) {
    const ends: ([number, number, number] | null)[] = [1, -1].map((sg) => {
      let cx = x, cy = y, s = 0;
      while (s < maxSteps) {
        cx += ax * sg; cy += ay * sg; s++;
        if (!inside(cx, cy)) return null;
        if (!g.L[cy * g.W + cx]) return [cx, cy, s * (ax && ay ? Math.SQRT2 : 1)];
      }
      return null;
    });
    const [e1, e2] = ends;
    if (e1 && e2) {
      const tot = e1[2] + e2[2];
      if (!best || tot < best.tot) best = { tot, a: [e2[0], e2[1]], b: [e1[0], e1[1]], dir: [ax, ay] };
    }
  }
  if (!best) return null;
  const p = g.ppm;
  const l = Math.hypot(best.dir[0], best.dir[1]);
  const ex = (best.dir[0] / l) * 0.6, ey = (best.dir[1] / l) * 0.6; // entra 0,6 mm no PVC de cada lado
  return {
    id,
    x1: Math.round(((best.a[0] + 0.5) / p - ex) * 100) / 100,
    y1: Math.round(((best.a[1] + 0.5) / p - ey) * 100) / 100,
    x2: Math.round(((best.b[0] + 0.5) / p + ex) * 100) / 100,
    y2: Math.round(((best.b[1] + 0.5) / p + ey) * 100) / 100,
    w,
  };
}

/** Aplica linhas, filetes livres, ajustes por trecho e limpeza de lascas. */
export function computeResult(g: Grid, doc: Doc): Result {
  const { W, H, N, ppm, L, P0, lab0, main0 } = g;
  const { nx, ny } = normal(doc.angle);
  const cx = W / 2, cy = H / 2;
  const F = new Uint8Array(N), BAND = new Uint8Array(N);
  const bands = doc.lines.map((l) => {
    let lo = (l.d - l.t / 2) * ppm, hi = (l.d + l.t / 2) * ppm;
    if (hi - lo < 1) { const m = (lo + hi) / 2; lo = m - 0.5; hi = m + 0.5; }
    return [lo, hi] as const;
  });
  const inBand = (dp: number) => {
    for (let k = 0; k < bands.length; k++) if (dp >= bands[k][0] && dp <= bands[k][1]) return true;
    return false;
  };
  if (bands.length) {
    if (Math.abs(nx) < 1e-9) {
      for (let y = 0; y < H; y++) if (inBand((y + 0.5 - cy) * ny)) for (let x = 0, i = y * W; x < W; x++, i++) { BAND[i] = 1; if (L[i]) F[i] = 1; }
    } else if (Math.abs(ny) < 1e-9) {
      for (let x = 0; x < W; x++) if (inBand((x + 0.5 - cx) * nx)) for (let y = 0, i = x; y < H; y++, i += W) { BAND[i] = 1; if (L[i]) F[i] = 1; }
    } else {
      for (let y = 0; y < H; y++) {
        const rb = (y + 0.5 - cy) * ny;
        for (let x = 0, i = y * W; x < W; x++, i++) if (inBand((x + 0.5 - cx) * nx + rb)) { BAND[i] = 1; if (L[i]) F[i] = 1; }
      }
    }
  }
  const segLab = new Int32Array(N);
  const rs = label(F, W, H, segLab);
  const segKeep = new Uint8Array(rs.n);
  if (doc.mode === 'full') segKeep.fill(1);
  else {
    for (let i = 0; i < N; i++) {
      if (!F[i]) continue;
      const s = segLab[i];
      if (segKeep[s]) continue;
      const x = i % W;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W];
      for (const j of nb) if (j >= 0 && j < N && !F[j] && P0[j] && lab0[j] !== main0) { segKeep[s] = 1; break; }
    }
  }
  for (const o of doc.overrides) {
    const s = findSeg(g, { F, segLab }, o.x * ppm, o.y * ppm, 3);
    if (s >= 0) segKeep[s] = o.on ? 1 : 0;
  }
  const Pf = P0.slice();
  for (let i = 0; i < N; i++) if (F[i] && segKeep[segLab[i]]) Pf[i] = 1;
  if (doc.bridges.length) {
    const FB = new Uint8Array(N);
    for (const b of doc.bridges) stampFreeBridge(g, b, FB);
    for (let i = 0; i < N; i++) if (FB[i]) Pf[i] = 1;
  }
  const labF = new Int32Array(N);
  const absorbed = new Uint8Array(N);
  let slivers = 0;
  // fiapos: corte mais estreito que `fiapo` (sobra quando a borda do filete quase encosta na da letra)
  if (doc.fiapo > 0 && (doc.lines.length || doc.bridges.length)) {
    const C = new Uint8Array(N);
    for (let i = 0; i < N; i++) C[i] = Pf[i] ? 0 : 1;
    const { thin } = thinPart(C, W, H, doc.fiapo * ppm);
    for (let i = 0; i < N; i++) if (thin[i]) { Pf[i] = 1; absorbed[i] = 1; }
  }
  if (doc.sliver > 0) {
    const C = new Uint8Array(N);
    for (let i = 0; i < N; i++) C[i] = Pf[i] ? 0 : 1;
    const rc = label(C, W, H, labF);
    const minA = doc.sliver * ppm * ppm;
    const small = new Uint8Array(rc.n);
    for (let l = 0; l < rc.n; l++) if (rc.areas[l] < minA) { small[l] = 1; slivers++; }
    if (slivers) for (let i = 0; i < N; i++) if (C[i] && small[labF[i]]) { Pf[i] = 1; absorbed[i] = 1; }
  }
  const lf = label(Pf, W, H, labF);
  let nFiletes = 0;
  for (let s = 0; s < segKeep.length; s++) nFiletes += segKeep[s];
  const res: Result = { Pf, labF, mainF: labF[0], loose: lf.n - 1, F, BAND, segLab, segKeep, nFiletes, slivers, absorbed, dots: [] };
  res.dots = computeDots(g, Pf, doc.dots);
  return res;
}
