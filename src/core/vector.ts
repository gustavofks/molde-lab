/**
 * Logo vetorial (PDF/AI): as curvas originais em vez da imagem rasterizada.
 *
 * Fluxo:
 *  1. `pdfOpsToVector` lê a lista de operações do pdf.js (sem DOM) e devolve os preenchimentos
 *     (anéis já achatados, regra de preenchimento e luminosidade da cor);
 *  2. `composeShape` aplica o modelo do pintor: cor escura soma ao desenho, cor clara apaga;
 *  3. a grade (`buildGrid`) rasteriza a forma só para a análise (peças soltas, linhas, filetes);
 *  4. `vectorTrace` corta o contorno final direto na geometria: desenho − filetes, com o Clipper2.
 */
import { Clipper, EndType, FillRule, JoinType, type PathD, type PathsD } from '@countertype/clipper2-ts';
import type { Grid } from './grid';
import { findSeg, type Result } from './bridges';
import { normal } from './lines';
import type { TraceResult } from './trace';
import type { Box, Doc } from './types';

export type { PathD, PathsD };

/** Um preenchimento do PDF: anéis no espaço da página (pontos, y para baixo). */
export interface VectorFill {
  rings: PathsD;
  evenOdd: boolean;
  /** luminosidade da cor (0 = preto, 255 = branco) */
  lum: number;
}

export interface VectorSource {
  fills: VectorFill[];
  /** o que não dá para usar como vetor (contorno com traço, texto, imagem) */
  stats: { fills: number; strokes: number; text: number; images: number };
}

/** Códigos de operação do pdf.js (`pdfjs.OPS`), passados de fora para o núcleo não depender do pdf.js. */
export type PdfOpCodes = Record<string, number>;

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

export type Seg = { c: 'M' | 'L'; x: number; y: number } | { c: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number } | { c: 'Z' };

/** Precisão das operações do Clipper (casas decimais) no espaço em que elas rodam. */
const PREC = 4;
/** União de um conjunto de caminhos consigo mesmo (normaliza: externos e furos com orientação certa). */
const unite = (a: PathsD, rule: FillRule) => Clipper.unionD(a, [], rule, PREC);

/**
 * Converte a lista de operações de uma página (`page.getOperatorList()`) em preenchimentos.
 * `base` é a transformação da página para a tela (`viewport.transform`, que inverte o Y).
 */
export function pdfOpsToVector(fnArray: ArrayLike<number>, argsArray: unknown[], OPS: PdfOpCodes, base: number[]): VectorSource {
  const stats = { fills: 0, strokes: 0, text: 0, images: 0 };
  let ctm = base.slice(0, 6) as M;
  const stack: { ctm: M; fill: number }[] = [];
  let fillLum = 0;
  let path: Seg[] = [];
  let cx = 0, cy = 0, sx = 0, sy = 0;
  const raw: { segs: Seg[]; evenOdd: boolean; lum: number }[] = [];
  const tp = (x: number, y: number) => ({ x: ctm[0] * x + ctm[2] * y + ctm[4], y: ctm[1] * x + ctm[3] * y + ctm[5] });
  const moveTo = (x: number, y: number) => { cx = sx = x; cy = sy = y; const p = tp(x, y); path.push({ c: 'M', ...p }); };
  const lineTo = (x: number, y: number) => { cx = x; cy = y; const p = tp(x, y); path.push({ c: 'L', ...p }); };
  const curveTo = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    const a = tp(x1, y1), b = tp(x2, y2), p = tp(x, y);
    cx = x; cy = y;
    path.push({ c: 'C', x1: a.x, y1: a.y, x2: b.x, y2: b.y, x: p.x, y: p.y });
  };
  const fill = (evenOdd: boolean) => {
    if (path.length && Number.isFinite(fillLum)) { raw.push({ segs: path, evenOdd, lum: fillLum }); stats.fills++; }
    path = [];
  };
  const set = (name: string) => OPS[name] ?? -999;
  const O = {
    save: set('save'), restore: set('restore'), transform: set('transform'), constructPath: set('constructPath'),
    moveTo: set('moveTo'), lineTo: set('lineTo'), curveTo: set('curveTo'), curveTo2: set('curveTo2'), curveTo3: set('curveTo3'),
    closePath: set('closePath'), rectangle: set('rectangle'),
    fill: set('fill'), eoFill: set('eoFill'), fillStroke: set('fillStroke'), eoFillStroke: set('eoFillStroke'),
    closeFillStroke: set('closeFillStroke'), closeEOFillStroke: set('closeEOFillStroke'),
    stroke: set('stroke'), closeStroke: set('closeStroke'), endPath: set('endPath'),
    setFillRGBColor: set('setFillRGBColor'), setFillTransparent: set('setFillTransparent'), setFillColorN: set('setFillColorN'),
    formBegin: set('paintFormXObjectBegin'), formEnd: set('paintFormXObjectEnd'), beginGroup: set('beginGroup'), endGroup: set('endGroup'),
    showText: set('showText'), showSpacedText: set('showSpacedText'),
    img: set('paintImageXObject'), inlineImg: set('paintInlineImageXObject'), imgMask: set('paintImageMaskXObject'),
    imgRepeat: set('paintImageXObjectRepeat'), shading: set('shadingFill'),
  };
  for (let k = 0; k < fnArray.length; k++) {
    const fn = fnArray[k];
    const args = (argsArray[k] ?? []) as unknown[];
    switch (fn) {
      case O.save: stack.push({ ctm, fill: fillLum }); break;
      case O.restore: { const s = stack.pop(); if (s) { ctm = s.ctm; fillLum = s.fill; } break; }
      case O.transform: ctm = mul(ctm, args.slice(0, 6) as M); break;
      case O.formBegin: stack.push({ ctm, fill: fillLum }); if (Array.isArray(args[0])) ctm = mul(ctm, args[0] as M); break;
      case O.formEnd: { const s = stack.pop(); if (s) { ctm = s.ctm; fillLum = s.fill; } break; }
      case O.beginGroup: {
        stack.push({ ctm, fill: fillLum });
        const gm = (args[0] as { matrix?: M } | undefined)?.matrix;
        if (gm) ctm = mul(ctm, gm);
        break;
      }
      case O.endGroup: { const s = stack.pop(); if (s) { ctm = s.ctm; fillLum = s.fill; } break; }
      case O.setFillRGBColor: {
        let r: number, g: number, b: number;
        if (typeof args[0] === 'string') { const h = args[0] as string; r = parseInt(h.slice(1, 3), 16); g = parseInt(h.slice(3, 5), 16); b = parseInt(h.slice(5, 7), 16); }
        else { const a = args[0] && typeof args[0] === 'object' ? (args[0] as ArrayLike<number>) : (args as unknown as ArrayLike<number>); r = +a[0]; g = +a[1]; b = +a[2]; }
        fillLum = 0.299 * r + 0.587 * g + 0.114 * b;
        break;
      }
      case O.setFillTransparent: case O.setFillColorN: fillLum = NaN; break;
      case O.constructPath: {
        const ops = args[0] as ArrayLike<number>, a = args[1] as ArrayLike<number>;
        for (let i = 0, j = 0; i < ops.length; i++) {
          const op = ops[i];
          if (op === O.rectangle) {
            const x = a[j++], y = a[j++], w = a[j++], h = a[j++];
            moveTo(x, y); lineTo(x + w, y); lineTo(x + w, y + h); lineTo(x, y + h); path.push({ c: 'Z' }); cx = sx; cy = sy;
          } else if (op === O.moveTo) { moveTo(a[j], a[j + 1]); j += 2; }
          else if (op === O.lineTo) { lineTo(a[j], a[j + 1]); j += 2; }
          else if (op === O.curveTo) { curveTo(a[j], a[j + 1], a[j + 2], a[j + 3], a[j + 4], a[j + 5]); j += 6; }
          else if (op === O.curveTo2) { curveTo(cx, cy, a[j], a[j + 1], a[j + 2], a[j + 3]); j += 4; }
          else if (op === O.curveTo3) { curveTo(a[j], a[j + 1], a[j + 2], a[j + 3], a[j + 2], a[j + 3]); j += 4; }
          else if (op === O.closePath) { path.push({ c: 'Z' }); cx = sx; cy = sy; }
        }
        break;
      }
      case O.fill: case O.fillStroke: case O.closeFillStroke: fill(false); break;
      case O.eoFill: case O.eoFillStroke: case O.closeEOFillStroke: fill(true); break;
      case O.stroke: case O.closeStroke: if (path.length) stats.strokes++; path = []; break;
      case O.endPath: path = []; break;
      case O.showText: case O.showSpacedText: stats.text++; break;
      case O.img: case O.inlineImg: case O.imgMask: case O.imgRepeat: case O.shading: stats.images++; break;
    }
  }
  return { fills: flattenFills(raw), stats };
}

/** Achata os preenchimentos com tolerância de 1/20000 do tamanho do desenho (logo de 300 mm → 0,015 mm). */
export function flattenFills(raw: { segs: Seg[]; evenOdd: boolean; lum: number }[]): VectorFill[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of raw) for (const s of f.segs) if (s.c !== 'Z') { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
  const tol = Math.max(1e-6, Math.max(x1 - x0, y1 - y0) / 20000);
  return raw.map((f) => ({ rings: flatten(f.segs, tol), evenOdd: f.evenOdd, lum: f.lum })).filter((f) => f.rings.length);
}

/** Achata os segmentos (curvas de Bézier viram retas com erro máximo `tol`). */
function flatten(segs: Seg[], tol: number): PathsD {
  const rings: PathsD = [];
  let cur: PathD = [];
  let px = 0, py = 0;
  const close = () => { if (cur.length >= 3) rings.push(cur); cur = []; };
  for (const s of segs) {
    if (s.c === 'M') { close(); cur.push({ x: s.x, y: s.y }); px = s.x; py = s.y; }
    else if (s.c === 'L') { if (!cur.length) cur.push({ x: px, y: py }); cur.push({ x: s.x, y: s.y }); px = s.x; py = s.y; }
    else if (s.c === 'C') {
      if (!cur.length) cur.push({ x: px, y: py });
      // fórmula de Wang: segmentos suficientes para o erro ficar abaixo de tol
      const dx = Math.max(Math.abs(px - 2 * s.x1 + s.x2), Math.abs(s.x1 - 2 * s.x2 + s.x));
      const dy = Math.max(Math.abs(py - 2 * s.y1 + s.y2), Math.abs(s.y1 - 2 * s.y2 + s.y));
      const n = Math.min(256, Math.max(1, Math.ceil(Math.sqrt((0.75 * Math.hypot(dx, dy)) / tol))));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
        cur.push({ x: a * px + b * s.x1 + c * s.x2 + d * s.x, y: a * py + b * s.y1 + c * s.y2 + d * s.y });
      }
      px = s.x; py = s.y;
    } else close();
  }
  close();
  return rings;
}

/**
 * Forma final do desenho a partir dos preenchimentos, na ordem de pintura:
 * cor escura (lum < threshold) soma, cor clara apaga. `invert` troca os papéis.
 */
export function composeShape(fills: VectorFill[], threshold: number, invert: boolean): PathsD {
  let acc: PathsD = [];
  let batch: PathsD[] = [], batchCut: boolean | null = null;
  const flush = () => {
    if (!batch.length) return;
    const region = unite(batch.flat(), FillRule.NonZero);
    if (batchCut) acc = acc.length ? Clipper.unionD(acc, region, FillRule.NonZero, PREC) : region;
    else if (acc.length) acc = Clipper.differenceD(acc, region, FillRule.NonZero, PREC);
    batch = [];
  };
  for (const f of fills) {
    const cut = (f.lum < threshold) !== invert;
    if (cut !== batchCut) { flush(); batchCut = cut; }
    // cada preenchimento é normalizado com a própria regra antes de entrar no lote
    batch.push(unite(f.rings, f.evenOdd ? FillRule.EvenOdd : FillRule.NonZero));
  }
  flush();
  return acc;
}

export function boundsOf(paths: PathsD): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) for (const q of p) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
  return x1 < x0 ? null : { x0, y0, x1, y1 };
}

/** Recorta os caminhos por uma caixa. */
export function clipToBox(paths: PathsD, b: Box): PathsD {
  const rect: PathD = [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
  return Clipper.intersectD(paths, [rect], FillRule.NonZero, PREC);
}

export function mapPaths(paths: PathsD, k: number, ox: number, oy: number, x0: number, y0: number): PathsD {
  return paths.map((p) => p.map((q) => ({ x: (q.x - x0) * k + ox, y: (q.y - y0) * k + oy })));
}

/**
 * Rasteriza a forma (regra não-zero) numa imagem cinza W×H: 0 dentro, 255 fora,
 * com cobertura parcial nas bordas (4 sub-linhas por pixel, cobertura horizontal exata).
 */
export function rasterize(paths: PathsD, W: number, H: number): Uint8Array {
  const SUB = 4;
  const rows: { x: number; w: number }[][] = Array.from({ length: H * SUB }, () => []);
  for (const p of paths) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if (a.y === b.y) continue;
      const w = a.y < b.y ? 1 : -1;
      const ya = Math.min(a.y, b.y), yb = Math.max(a.y, b.y);
      const s0 = Math.max(0, Math.ceil(ya * SUB - 0.5)), s1 = Math.min(H * SUB - 1, Math.ceil(yb * SUB - 0.5) - 1);
      for (let s = s0; s <= s1; s++) {
        const y = (s + 0.5) / SUB;
        rows[s].push({ x: a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x), w });
      }
    }
  }
  const cov = new Float32Array(W * H);
  for (let s = 0; s < rows.length; s++) {
    const xs = rows[s];
    if (!xs.length) continue;
    xs.sort((p, q) => p.x - q.x);
    const r = ((s / SUB) | 0) * W;
    let wind = 0;
    for (let k = 0; k < xs.length - 1; k++) {
      wind += xs[k].w;
      if (!wind) continue;
      const xa = Math.max(0, xs[k].x), xb = Math.min(W, xs[k + 1].x);
      if (xb <= xa) continue;
      const ia = Math.floor(xa), ib = Math.floor(xb);
      if (ia === ib) { cov[r + ia] += (xb - xa) / SUB; continue; }
      cov[r + ia] += (ia + 1 - xa) / SUB;
      for (let x = ia + 1; x < ib; x++) cov[r + x] += 1 / SUB;
      if (ib < W) cov[r + ib] += (xb - ib) / SUB;
    }
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(255 * (1 - Math.min(1, cov[i])));
  return out;
}

const area = (p: PathD) => Clipper.areaD(p);

function pointIn(p: PathD, x: number, y: number) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Retângulo (pontas retas) de largura `w` entre dois pontos. */
function bar(x1: number, y1: number, x2: number, y2: number, w: number, ext = 0): PathD {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1e-9;
  const ux = dx / l, uy = dy / l, nx = (-uy * w) / 2, ny = (ux * w) / 2;
  const ax = x1 - ux * ext, ay = y1 - uy * ext, bx = x2 + ux * ext, by = y2 + uy * ext;
  return [{ x: ax + nx, y: ay + ny }, { x: bx + nx, y: by + ny }, { x: bx - nx, y: by - ny }, { x: ax - nx, y: ay - ny }];
}

/**
 * Contorno de corte calculado na geometria vetorial (grade em pixels, mesmo formato do `trace`):
 * desenho − (trechos de linha que viram filete ∪ filetes livres), sem lascas e sem ilhas minúsculas.
 */
export function vectorTrace(g: Grid, res: Result, doc: Doc): TraceResult {
  const logo = g.vec!;
  const ppm = g.ppm;
  const remove: PathsD = [];
  if (doc.lines.length) {
    const { nx, ny, ux, uy } = normal(doc.angle);
    const L = g.W + g.H;
    const strips: PathsD = doc.lines.map((l) => {
      const cx = g.W / 2 + nx * l.d * ppm, cy = g.H / 2 + ny * l.d * ppm;
      return bar(cx - ux * L, cy - uy * L, cx + ux * L, cy + uy * L, Math.max(1, l.t * ppm));
    });
    const pieces = Clipper.intersectD(logo, unite(strips, FillRule.NonZero), FillRule.NonZero, PREC);
    const outerSign = Math.sign(pieces.reduce((m, p) => (Math.abs(area(p)) > Math.abs(m) ? area(p) : m), 0)) || 1;
    for (const p of pieces) {
      if (Math.sign(area(p)) !== outerSign) continue;
      if (keepPiece(g, res, doc, p)) remove.push(p);
    }
  }
  for (const b of doc.bridges) remove.push(bar(b.x1 * ppm, b.y1 * ppm, b.x2 * ppm, b.y2 * ppm, Math.max(1, b.w * ppm), 0.5));
  // lascas e ilhas de PVC que o raster preencheu viram PVC/corte também aqui
  let cut = remove.length ? Clipper.differenceD(logo, unite(remove, FillRule.NonZero), FillRule.NonZero, PREC) : logo;
  // abertura (encolhe e devolve fiapo/2): some fiapo de corte mais fino que `fiapo`, que sobra quando a
  // borda do filete cai quase em cima da borda da letra; cantos ficam iguais (junção em ponta).
  // Mínimo de 0,1 mm (fio que o laser nem consegue cortar separado).
  const e = Math.max(0.1, (remove.length ? doc.fiapo : 0) / 2) * ppm;
  cut = Clipper.inflatePathsD(Clipper.inflatePathsD(cut, -e, JoinType.Miter, EndType.Polygon, 10, PREC), e, JoinType.Miter, EndType.Polygon, 10, PREC);
  const minCut = Math.max(doc.sliver, 0.25) * ppm * ppm, minHole = 0.5 * ppm * ppm;
  const sign = Math.sign(cut.reduce((m, p) => (Math.abs(area(p)) > Math.abs(m) ? area(p) : m), 0)) || 1;
  const outers = cut.filter((p) => Math.sign(area(p)) === sign);
  const holes = cut.filter((p) => Math.sign(area(p)) !== sign && Math.abs(area(p)) >= minHole);
  const owner = holes.map((h) => {
    let best = -1, ba = Infinity;
    outers.forEach((o, i) => { const a = Math.abs(area(o)); if (a < ba && pointIn(o, h[0].x, h[0].y)) { best = i; ba = a; } });
    return best;
  });
  const net = outers.map((o) => Math.abs(area(o)));
  holes.forEach((h, k) => { if (owner[k] >= 0) net[owner[k]] -= Math.abs(area(h)); });
  const loops: number[][] = [];
  let lenPx = 0;
  const emit = (p: PathD) => {
    const pts: number[] = [];
    for (const q of p) pts.push(q.x, q.y);
    for (let i = 0; i < p.length; i++) lenPx += Math.hypot(p[(i + 1) % p.length].x - p[i].x, p[(i + 1) % p.length].y - p[i].y);
    loops.push(pts);
  };
  outers.forEach((o, i) => { if (net[i] >= minCut) emit(o); });
  holes.forEach((h, k) => { if (owner[k] < 0 || net[owner[k]] >= minCut) emit(h); });
  const bridges = remove.length ? Clipper.intersectD(logo, unite(remove, FillRule.NonZero), FillRule.NonZero, PREC).map((p) => p.flatMap((q) => [q.x, q.y])) : [];
  return { loops, lenPx, bridges };
}

/** Decide se um pedaço (linha ∩ desenho) vira filete, olhando o trecho correspondente na grade. */
function keepPiece(g: Grid, res: Result, doc: Doc, p: PathD): boolean {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of p) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
  const votes = new Map<number, number>();
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(g.H - 1, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(g.W - 1, Math.ceil(x1)); x++) {
      const i = y * g.W + x;
      if (res.F[i] && pointIn(p, x + 0.5, y + 0.5)) votes.set(res.segLab[i], (votes.get(res.segLab[i]) ?? 0) + 1);
    }
  }
  if (!votes.size) {
    // pedaço menor que um pixel: usa o trecho mais perto
    const s = findSeg(g, res, (x0 + x1) / 2, (y0 + y1) / 2, 2);
    return s >= 0 ? !!res.segKeep[s] : doc.mode === 'full';
  }
  let best = -1, bv = -1;
  votes.forEach((v, s) => { if (v > bv) { bv = v; best = s; } });
  return !!res.segKeep[best];
}
