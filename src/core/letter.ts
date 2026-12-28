/**
 * Filetes "por letra" (como o estêncil feito à mão, versão 3 das referências): cada letra ganha
 * 1 a 3 faixas horizontais só dela, na altura que melhor serve àquela letra:
 *  - dividem a letra em pedaços parecidos (como "nº de faixas", mas por letra);
 *  - encostam nas bordas horizontais do desenho (braço do E, barra do H) em vez de deixar
 *    tirinha de corte fina entre a faixa e a borda;
 *  - passam pelos miolos, para nada cair.
 * Cada faixa vira um filete por traço que ela atravessa. No fim, peça que ainda cairia ganha
 * um filete no caminho mais curto até o PVC preso.
 */
import { computeResult } from './bridges';
import type { Grid } from './grid';
import { label } from './label';
import type { Doc, FreeBridge } from './types';

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Filete em mm que atravessa de (ax, ay) a (bx, by) (pixels de PVC), entrando `ext` mm no PVC. */
function toBridge(g: Grid, ax: number, ay: number, bx: number, by: number, w: number, id: number, ext = 0.6): FreeBridge {
  const p = g.ppm;
  const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
  const ux = dx / l, uy = dy / l;
  return {
    id, auto: true, w,
    x1: r2((ax + 0.5 + ux * 0.5) / p - ux * ext), y1: r2((ay + 0.5 + uy * 0.5) / p - uy * ext),
    x2: r2((bx + 0.5 - ux * 0.5) / p + ux * ext), y2: r2((by + 0.5 - uy * 0.5) / p + uy * ext),
  };
}

export function letterBridges(g: Grid, doc: Doc, newId: () => number): FreeBridge[] {
  const { W, H, N, ppm, L, P0, lab0, main0 } = g;
  const t = Math.max(1, Math.round(doc.thick * ppm));
  const kMax = Math.max(1, Math.min(3, Math.round(doc.perLetter)));
  const out: FreeBridge[] = [];
  const lab = new Int32Array(N);
  const r = label(L, W, H, lab);
  const boxes = Array.from({ length: r.n }, () => ({ x0: W, y0: H, x1: -1, y1: -1 }));
  for (let i = 0; i < N; i++) {
    if (!L[i]) continue;
    const b = boxes[lab[i]], x = i % W, y = (i / W) | 0;
    if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
  }
  const gap = Math.max(1.5 * ppm, 2 * doc.minCut * ppm);
  for (let l = 0; l < r.n; l++) {
    const bx = boxes[l];
    const h = bx.y1 - bx.y0 + 1, bw = bx.x1 - bx.x0 + 1;
    // letra baixa demais para faixa (ponto, traço pequeno): fica sem
    const k = Math.min(kMax, Math.floor((h - t) / (2 * t)));
    if (k < 1 || r.areas[l] < 4 * t * t) continue;
    // perfil: quantos pixels da letra em cada linha; borda horizontal = mudança no perfil
    const c = new Float64Array(h + 2);
    for (let y = bx.y0; y <= bx.y1; y++) for (let x = bx.x0; x <= bx.x1; x++) if (lab[y * W + x] === l && L[y * W + x]) c[y - bx.y0 + 1]++;
    const edge = new Float64Array(h + 1); // edge[e]: entre a linha e-1 e e (em coordenadas locais, e = 0..h)
    for (let e = 0; e <= h; e++) edge[e] = Math.abs(c[e + 1] - c[e]) / bw;
    // miolos que encostam nesta letra (faixa precisa passar por eles)
    const islands = new Map<number, { y0: number; y1: number }>();
    for (let y = bx.y0; y <= bx.y1; y++) for (let x = bx.x0; x <= bx.x1; x++) {
      const i = y * W + x;
      if (!P0[i] || lab0[i] === main0) continue;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W];
      if (!nb.some((j) => j >= 0 && j < N && lab[j] === l && L[j])) continue;
      const it = islands.get(lab0[i]) ?? { y0: y, y1: y };
      it.y0 = Math.min(it.y0, y); it.y1 = Math.max(it.y1, y);
      islands.set(lab0[i], it);
    }
    // custo de uma faixa com topo em `lo` (linha local): tirinha entre a faixa e uma borda próxima
    const cost = (lo: number) => {
      const hi = lo + t;
      let s = 0;
      for (let d = 1; d < gap; d++) {
        const wgt = (gap - d) / gap;
        if (lo - d >= 0) s += edge[lo - d] * wgt;
        if (hi + d <= h) s += edge[hi + d] * wgt;
      }
      // faixa atravessa o traço no lugar estreito: cobrir muito da letra (barra do A, do 4) custa caro
      let cov = 0;
      for (let y = lo; y < hi && y < h; y++) cov += c[y + 1];
      s += (2 * cov) / (t * bw);
      // faixa encostada numa borda (braço do E, barra do H) fica limpa: bônus
      for (const e of [lo, lo - 1, lo + 1, hi, hi - 1, hi + 1]) if (e >= 0 && e <= h) s -= 0.5 * edge[e];
      return s;
    };
    const piece = (h - k * t) / (k + 1);
    const tops: number[] = [];
    for (let j = 1; j <= k; j++) {
      const target = Math.round(j * piece + (j - 1) * t);
      const span = Math.max(1, Math.floor(piece * 0.4));
      let best = target, bs = Infinity;
      for (let lo = target - span; lo <= target + span; lo++) {
        if (lo < Math.max(1, piece * 0.45) || lo + t > h - Math.max(1, piece * 0.45)) continue;
        if (tops.length && lo < tops[tops.length - 1] + t + piece * 0.45) continue;
        const sc = cost(lo) + (0.6 * Math.abs(lo - target)) / piece;
        if (sc < bs) { bs = sc; best = lo; }
      }
      tops.push(best);
    }
    // miolo que nenhuma faixa atravessa: puxa a faixa mais perto para o meio dele
    for (const it of islands.values()) {
      const a = it.y0 - bx.y0, b = it.y1 - bx.y0;
      if (tops.some((lo) => lo < b && lo + t > a)) continue;
      const mid = Math.round((a + b) / 2 - t / 2);
      let jn = 0;
      tops.forEach((lo, j) => { if (Math.abs(lo - mid) < Math.abs(tops[jn] - mid)) jn = j; });
      tops[jn] = Math.max(0, Math.min(h - t, mid));
    }
    // cada faixa vira um filete por traço atravessado
    for (const lo of tops) {
      const y0 = bx.y0 + lo, y1 = Math.min(bx.y1, y0 + t - 1);
      const cols = new Uint8Array(bw);
      for (let y = y0; y <= y1; y++) for (let x = bx.x0; x <= bx.x1; x++) if (lab[y * W + x] === l && L[y * W + x]) cols[x - bx.x0] = 1;
      const yc = (y0 + y1 + 1) / 2 / ppm;
      for (let x = 0; x < bw;) {
        if (!cols[x]) { x++; continue; }
        let e = x;
        while (e < bw && cols[e]) e++;
        out.push({ id: newId(), auto: true, w: doc.thick, x1: r2((bx.x0 + x) / ppm - 0.6), y1: r2(yc), x2: r2((bx.x0 + e) / ppm + 0.6), y2: r2(yc) });
        x = e;
      }
    }
  }
  return [...out, ...holdLoose(g, doc, out, newId)];
}

/** Filetes extras para as peças que ainda cairiam: caminho mais curto (8 direções) até PVC de outra peça. */
function holdLoose(g: Grid, doc: Doc, base: FreeBridge[], newId: () => number): FreeBridge[] {
  const { W, H, N, ppm, L, P0 } = g;
  const extra: FreeBridge[] = [];
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  const maxSteps = Math.round(40 * ppm);
  for (let round = 0; round < 6; round++) {
    const res = computeResult(g, { ...doc, lines: [], overrides: [], bridges: [...doc.bridges.filter((b) => !b.auto), ...base, ...extra] });
    if (!res.loose) break;
    const { labF, mainF } = res;
    const looseLabs = new Set<number>();
    for (let i = 0; i < N; i++) if (res.Pf[i] && labF[i] !== mainF) looseLabs.add(labF[i]);
    let added = 0;
    for (const ll of looseLabs) {
      let best: { len: number; ax: number; ay: number; bx: number; by: number } | null = null;
      for (let i = 0; i < N; i++) {
        if (labF[i] !== ll || !P0[i] || !res.Pf[i]) continue;
        const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of dirs) {
          if (x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H || !L[(y + dy) * W + x + dx]) continue;
          const diag = dx && dy ? Math.SQRT2 : 1;
          let s = 1;
          while (s < maxSteps) {
            const X = x + dx * s, Y = y + dy * s;
            if (X < 0 || Y < 0 || X >= W || Y >= H) { s = maxSteps; break; }
            const j = Y * W + X;
            if (res.Pf[j]) break;
            s++;
          }
          if (s >= maxSteps) continue;
          const X = x + dx * s, Y = y + dy * s, j = Y * W + X;
          if (labF[j] === ll) continue;
          // preferir chegar no PVC preso e em linha reta (diagonal custa um pouco mais)
          const len = s * diag * (dx && dy ? 1.15 : 1) * (labF[j] === mainF ? 1 : 1.3);
          if (!best || len < best.len) best = { len, ax: x, ay: y, bx: X, by: Y };
        }
      }
      if (best) { extra.push(toBridge(g, best.ax, best.ay, best.bx, best.by, doc.thick, newId())); added++; }
    }
    if (!added) break;
  }
  return extra;
}
