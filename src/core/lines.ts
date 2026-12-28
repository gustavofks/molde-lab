import type { Grid } from './grid';
import type { Line, LineOptions } from './types';

/** Normal (nx, ny) e direção (ux, uy) das linhas para um ângulo em graus. 0° = horizontal. */
export function normal(angleDeg: number) {
  const a = (angleDeg * Math.PI) / 180;
  return { nx: Math.sin(a), ny: Math.cos(a), ux: Math.cos(a), uy: -Math.sin(a) };
}

/** Posição (mm ao longo da normal, a partir do centro da placa) do ponto de grade (gx, gy). */
export function dOf(g: Grid, angleDeg: number, gx: number, gy: number): number {
  const { nx, ny } = normal(angleDeg);
  return ((gx - g.W / 2) * nx + (gy - g.H / 2) * ny) / g.ppm;
}

/** Faixa de `d` que a placa ocupa (mm). */
export function plateDRange(g: Grid, angleDeg: number): [number, number] {
  const { nx, ny } = normal(angleDeg);
  const ds = [[0, 0], [g.W, 0], [0, g.H], [g.W, g.H]].map(([x, y]) => ((x - g.W / 2) * nx + (y - g.H / 2) * ny) / g.ppm);
  return [Math.min(...ds), Math.max(...ds)];
}

/** Trecho da linha (centro) recortado pelo retângulo da placa, em pixels de grade. */
export function lineSegment(g: Grid, angleDeg: number, d: number) {
  const { nx, ny, ux, uy } = normal(angleDeg);
  const bx = g.W / 2 + nx * d * g.ppm, by = g.H / 2 + ny * d * g.ppm;
  let t0 = -1e9, t1 = 1e9;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (!(clip(-ux, bx) && clip(ux, g.W - bx) && clip(-uy, by) && clip(uy, g.H - by))) return null;
  return { x1: bx + ux * t0, y1: by + uy * t0, x2: bx + ux * t1, y2: by + uy * t1, ux, uy, nx, ny };
}

/**
 * Distribui as linhas de alça automaticamente.
 * - count: divide a altura do desenho em `bands` faixas de corte iguais separadas por filetes de `thick` mm
 *   (a primeira faixa começa no topo do desenho e a última termina na base);
 * - spacing: linhas a cada `spacing` mm, deslocadas para cruzar o máximo de peças soltas.
 * Com `ensure`, peças que nenhuma linha cruza ganham uma linha extra.
 */
export function distribute(g: Grid, o: LineOptions, newId: () => number): Line[] {
  if (o.distMode === 'letter') return [];
  const { nx, ny } = normal(o.angle);
  const cx = g.W / 2, cy = g.H / 2;
  let dmin = Infinity, dmax = -Infinity;
  const nl = g.islands + 2;
  const imin = new Float64Array(nl).fill(Infinity), imax = new Float64Array(nl).fill(-Infinity);
  for (let y = 0; y < g.H; y++) {
    const rb = (y + 0.5 - cy) * ny;
    for (let x = 0; x < g.W; x++) {
      const i = y * g.W + x;
      const dp = ((x + 0.5 - cx) * nx + rb) / g.ppm;
      if (g.L[i]) { if (dp < dmin) dmin = dp; if (dp > dmax) dmax = dp; }
      else if (g.lab0[i] !== g.main0) {
        const l = g.lab0[i];
        if (dp < imin[l]) imin[l] = dp;
        if (dp > imax[l]) imax[l] = dp;
      }
    }
  }
  const ivs: [number, number][] = [];
  for (let l = 0; l < nl; l++) if (l !== g.main0 && imin[l] <= imax[l]) ivs.push([imin[l], imax[l]]);
  const t = o.thick;
  const ds: number[] = [];
  if (dmin <= dmax) {
    const half = 0.5 / g.ppm;
    dmin -= half;
    dmax += half;
    if (o.distMode === 'count') {
      let n = Math.max(1, Math.round(o.bands));
      const h = dmax - dmin;
      while (n > 1 && (h - (n - 1) * t) / n < 0.4) n--;
      const band = (h - (n - 1) * t) / n;
      for (let k = 1; k < n; k++) ds.push(dmin + k * band + (k - 0.5) * t);
    } else {
      const s = Math.max(0.5, o.spacing);
      let best = { o: dmin + s / 2, c: -1, sym: Infinity };
      for (let k = 0; k < 32; k++) {
        const off = dmin + ((k + 0.5) / 32) * s;
        let crossed = 0;
        for (const [a, b] of ivs) { const j = Math.ceil((a - off) / s); if (off + j * s <= b) crossed++; }
        let last = off;
        while (last + s <= dmax) last += s;
        const sym = Math.abs(off - dmin - (dmax - last));
        if (crossed > best.c || (crossed === best.c && sym < best.sym)) best = { o: off, c: crossed, sym };
      }
      for (let d = best.o; d <= dmax + 1e-9; d += s) ds.push(d);
    }
    if (o.ensure) {
      const covers = (d: number, a: number, b: number) => d + t / 2 >= a && d - t / 2 <= b;
      const un = ivs.filter(([a, b]) => !ds.some((d) => covers(d, a, b))).sort((p, q) => p[1] - q[1]);
      let lastAdded = -Infinity;
      for (const [a, b] of un) {
        if (covers(lastAdded, a, b)) continue;
        const p = b - Math.min(t / 2, (b - a) / 2);
        ds.push(p);
        lastAdded = p;
      }
    }
  }
  ds.sort((p, q) => p - q);
  return ds.map((d) => ({ id: newId(), d: Math.round(d * 100) / 100, t }));
}
