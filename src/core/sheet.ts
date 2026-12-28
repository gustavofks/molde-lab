/**
 * Chapa: várias placas (do mesmo logo ou de projetos diferentes) numa chapa do tamanho da mesa do laser.
 * Cada placa vira uma `Part` em mm; o arranjo usa MaxRects (melhor encaixe pelo lado curto), com giro de 90°.
 */

export interface Part {
  name: string;
  /** tamanho da placa (mm) */
  w: number;
  h: number;
  /** contornos de corte em mm, y para baixo, a partir do canto da placa: [x0, y0, x1, y1, ...] */
  loops: number[][];
  /** centros das bolinhas (mm) */
  dots: number[];
  dotR: number;
  corner: number;
  outline: boolean;
  /** quanto o corte do contorno da placa anda para fora (meio kerf), para a placa manter a medida */
  outlineOff?: number;
}

export interface Placed {
  part: number;
  x: number;
  y: number;
  /** girada 90° (horário) */
  rot: boolean;
}

export interface SheetOptions {
  w: number;
  h: number;
  /** espaço entre placas (mm) */
  gap: number;
  /** margem da borda da chapa (mm) */
  margin: number;
  rotate: boolean;
}

export interface SheetLayout {
  placed: Placed[];
  /** quantas de cada parte não couberam */
  left: number[];
  /** fração da chapa ocupada pelas placas */
  usage: number;
}

interface Rect { x: number; y: number; w: number; h: number }

/** Arranja `qty[i]` cópias de cada parte. Peças maiores primeiro. */
export function layoutSheet(parts: Pick<Part, 'w' | 'h'>[], qty: number[], o: SheetOptions): SheetLayout {
  const g = Math.max(0, o.gap);
  // cada placa ocupa w+gap × h+gap; a área útil ganha +gap para a última caber sem folga sobrando
  const W = o.w - 2 * o.margin + g, H = o.h - 2 * o.margin + g;
  let free: Rect[] = W > 0 && H > 0 ? [{ x: 0, y: 0, w: W, h: H }] : [];
  const items: number[] = [];
  parts.forEach((_, i) => { for (let k = 0; k < Math.max(0, Math.floor(qty[i] ?? 0)); k++) items.push(i); });
  items.sort((a, b) => parts[b].w * parts[b].h - parts[a].w * parts[a].h);
  const placed: Placed[] = [];
  const left = parts.map(() => 0);
  const eps = 1e-6;
  for (const i of items) {
    const p = parts[i];
    let best: { r: Rect; rot: boolean; s1: number; s2: number } | null = null;
    for (const rot of o.rotate ? [false, true] : [false]) {
      const w = (rot ? p.h : p.w) + g, h = (rot ? p.w : p.h) + g;
      for (const r of free) {
        if (w > r.w + eps || h > r.h + eps) continue;
        const a = r.w - w, b = r.h - h, s1 = Math.min(a, b), s2 = Math.max(a, b);
        if (!best || s1 < best.s1 - eps || (Math.abs(s1 - best.s1) <= eps && s2 < best.s2)) best = { r, rot, s1, s2 };
      }
    }
    if (!best) { left[i]++; continue; }
    const w = (best.rot ? p.h : p.w) + g, h = (best.rot ? p.w : p.h) + g;
    const pr: Rect = { x: best.r.x, y: best.r.y, w, h };
    placed.push({ part: i, x: o.margin + pr.x, y: o.margin + pr.y, rot: best.rot });
    // corta os retângulos livres que encostam na peça
    const next: Rect[] = [];
    for (const r of free) {
      if (pr.x >= r.x + r.w - eps || pr.x + pr.w <= r.x + eps || pr.y >= r.y + r.h - eps || pr.y + pr.h <= r.y + eps) { next.push(r); continue; }
      if (pr.x > r.x + eps) next.push({ x: r.x, y: r.y, w: pr.x - r.x, h: r.h });
      if (pr.x + pr.w < r.x + r.w - eps) next.push({ x: pr.x + pr.w, y: r.y, w: r.x + r.w - pr.x - pr.w, h: r.h });
      if (pr.y > r.y + eps) next.push({ x: r.x, y: r.y, w: r.w, h: pr.y - r.y });
      if (pr.y + pr.h < r.y + r.h - eps) next.push({ x: r.x, y: pr.y + pr.h, w: r.w, h: r.y + r.h - pr.y - pr.h });
    }
    // tira os contidos em outros
    free = next.filter((r, k) => !next.some((q, j) => j !== k && r.x >= q.x - eps && r.y >= q.y - eps && r.x + r.w <= q.x + q.w + eps && r.y + r.h <= q.y + q.h + eps && (j < k || r.w !== q.w || r.h !== q.h || r.x !== q.x || r.y !== q.y)));
  }
  const area = placed.reduce((s, pl) => s + parts[pl.part].w * parts[pl.part].h, 0);
  return { placed, left, usage: o.w > 0 && o.h > 0 ? area / (o.w * o.h) : 0 };
}

/** Quantas cópias de uma parte cabem sozinhas na chapa. */
export function maxCopies(part: Pick<Part, 'w' | 'h'>, o: SheetOptions): number {
  const cap = Math.max(1, Math.floor(((o.w * o.h) / Math.max(1, part.w * part.h)) + 1));
  return layoutSheet([part], [cap], o).placed.length;
}

/** Ponto da placa (mm, y para baixo) → ponto da chapa. */
export function placePoint(pl: Placed, part: Pick<Part, 'w' | 'h'>, x: number, y: number): [number, number] {
  return pl.rot ? [pl.x + (part.h - y), pl.y + x] : [pl.x + x, pl.y + y];
}

/** Contorno da placa (retângulo, com canto arredondado se houver), em mm da placa. */
export function outlinePoly(p: Pick<Part, 'w' | 'h' | 'corner' | 'outlineOff'>): [number, number][] {
  const o = p.outlineOff ?? 0;
  if (o) {
    const q = outlinePoly({ w: p.w + 2 * o, h: p.h + 2 * o, corner: p.corner > 0 ? p.corner + o : 0 });
    return q.map(([x, y]) => [x - o, y - o]);
  }
  const r = Math.min(p.corner, p.w / 2, p.h / 2);
  if (r <= 0) return [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]];
  const pts: [number, number][] = [];
  const arc = (cx: number, cy: number, a0: number) => {
    for (let s = 0; s <= 8; s++) { const a = a0 + (s / 8) * (Math.PI / 2); pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  };
  arc(p.w - r, r, -Math.PI / 2);
  arc(p.w - r, p.h - r, 0);
  arc(r, p.h - r, Math.PI / 2);
  arc(r, r, Math.PI);
  return pts;
}

/** Comprimento de corte de uma placa (mm). */
export function partCutMm(p: Part): number {
  let s = 0;
  for (const l of p.loops) for (let i = 0; i < l.length; i += 2) s += Math.hypot(l[(i + 2) % l.length] - l[i], l[(i + 3) % l.length] - l[i + 1]);
  s += (p.dots.length / 2) * 2 * Math.PI * p.dotR;
  if (p.outline) { const o = outlinePoly(p); for (let i = 0; i < o.length; i++) s += Math.hypot(o[(i + 1) % o.length][0] - o[i][0], o[(i + 1) % o.length][1] - o[i][1]); }
  return s;
}
