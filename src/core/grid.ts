import { label } from './label';
import type { Box, GrayImage, GridOptions } from './types';
import { boundsOf, clipToBox, composeShape, mapPaths, rasterize, type PathsD, type VectorSource } from './vector';

/** Origem do logo: imagem (PNG, JPG, SVG renderizado) ou vetor (PDF/AI). */
export type Source = { kind: 'raster'; img: GrayImage } | ({ kind: 'vector' } & VectorSource);

/**
 * Grade de trabalho: a placa inteira em pixels.
 * L = 1 onde o laser corta (desenho); P0 = 1 onde fica PVC (antes dos filetes).
 */
export interface Grid {
  W: number;
  H: number;
  N: number;
  /** pixels por mm */
  ppm: number;
  /** cinza reamostrado (para a vista "Original") */
  gray: Uint8Array;
  L: Uint8Array;
  P0: Uint8Array;
  /** rótulos do PVC antes dos filetes; o rótulo da borda é `main0` */
  lab0: Int32Array;
  main0: number;
  /** peças de PVC que cairiam sem filete */
  islands: number;
  /** caixa do desenho em pixels (null se vazio) */
  lbox: Box | null;
  /** logo vetorial em pixels da grade (só quando a origem é vetor) */
  vec?: PathsD;
}

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
  empty: boolean;
}

const isCut = (g: number, threshold: number, invert: boolean) => (g < threshold) !== invert;

/** Caixa do desenho na imagem de origem. */
export function findCrop(img: GrayImage, threshold: number, invert: boolean): Crop {
  const { width: w, height: h, data } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      if (isCut(data[r + x], threshold, invert)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h, empty: true };
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, empty: false };
}

/** Reamostra o recorte para `tw` × `th` com média de sub-amostras bilineares. */
export function resample(img: GrayImage, crop: Crop, tw: number, th: number): Uint8Array {
  const out = new Uint8Array(tw * th);
  const { width: sw, height: sh, data } = img;
  const sx = crop.w / tw, sy = crop.h / th;
  const kx = Math.min(4, Math.max(1, Math.ceil(sx)));
  const ky = Math.min(4, Math.max(1, Math.ceil(sy)));
  const at = (x: number, y: number) => data[Math.min(sh - 1, Math.max(0, y)) * sw + Math.min(sw - 1, Math.max(0, x))];
  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) {
      let acc = 0;
      for (let j = 0; j < ky; j++) {
        const fy = crop.y + (ty + (j + 0.5) / ky) * sy - 0.5;
        const y0 = Math.floor(fy), wy = fy - y0;
        for (let i = 0; i < kx; i++) {
          const fx = crop.x + (tx + (i + 0.5) / kx) * sx - 0.5;
          const x0 = Math.floor(fx), wx = fx - x0;
          const a = at(x0, y0) * (1 - wx) + at(x0 + 1, y0) * wx;
          const b = at(x0, y0 + 1) * (1 - wx) + at(x0 + 1, y0 + 1) * wx;
          acc += a * (1 - wy) + b * wy;
        }
      }
      out[ty * tw + tx] = Math.round(acc / (kx * ky));
    }
  }
  return out;
}

/** Tamanho do logo na grade: largura `quality` px (altura limitada a 85% disso). */
function fitSize(w: number, h: number, q: number) {
  let s = q / w;
  if (h * s > q * 0.85) s = (q * 0.85) / h;
  const lw = Math.max(16, Math.round(w * s));
  return { lw, lh: Math.max(16, Math.round(h * (lw / w))), k: lw / w };
}

/** Extensão da origem (onde as frações do recorte se apoiam): imagem inteira ou caixa de todos os preenchimentos. */
export function sourceExtent(s: Source): Box {
  if (s.kind === 'raster') return { x0: 0, y0: 0, x1: s.img.width, y1: s.img.height };
  return boundsOf(s.fills.flatMap((f) => f.rings)) ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
}

/** Caixa do recorte na origem (null = arquivo inteiro ou recorte inválido). */
export function cropBox(s: Source, c: Box | null | undefined): Box | null {
  if (!c || !(c.x1 > c.x0) || !(c.y1 > c.y0)) return null;
  const e = sourceExtent(s), w = e.x1 - e.x0, h = e.y1 - e.y0;
  return { x0: e.x0 + c.x0 * w, y0: e.y0 + c.y0 * h, x1: e.x0 + c.x1 * w, y1: e.y0 + c.y1 * h };
}

/** Pedaço da imagem dentro da caixa (pixels). */
export function cropImage(img: GrayImage, cb: Box): GrayImage {
  const x0 = Math.max(0, Math.floor(cb.x0)), y0 = Math.max(0, Math.floor(cb.y0));
  const w = Math.max(1, Math.min(img.width, Math.ceil(cb.x1)) - x0), h = Math.max(1, Math.min(img.height, Math.ceil(cb.y1)) - y0);
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) data.set(img.data.subarray((y0 + y) * img.width + x0, (y0 + y) * img.width + x0 + w), y * w);
  return { width: w, height: h, data };
}

export function buildGrid(src: Source | GrayImage, o: GridOptions): Grid {
  const s: Source = 'kind' in src ? src : { kind: 'raster', img: src };
  const cb = cropBox(s, o.crop);
  if (s.kind === 'vector') {
    let shape = composeShape(s.fills, o.threshold, o.invert);
    if (cb) shape = clipToBox(shape, cb);
    const b = boundsOf(shape);
    if (b && b.x1 - b.x0 > 0 && b.y1 - b.y0 > 0) {
      const { lw, lh, k } = fitSize(b.x1 - b.x0, b.y1 - b.y0, o.quality);
      const ppm = lw / o.logoMm;
      const mx = Math.max(4, Math.round(o.marginX * ppm)), my = Math.max(4, Math.round(o.marginY * ppm));
      const W = lw + 2 * mx, H = lh + 2 * my;
      const vec = mapPaths(shape, k, mx, my, b.x0, b.y0);
      // a forma já foi classificada (escuro/claro); o cinza só marca dentro/fora
      const gray = rasterize(vec, W, H);
      const L = new Uint8Array(W * H);
      for (let i = 0; i < L.length; i++) if (gray[i] < 128) L[i] = 1;
      return finishGrid(W, H, ppm, gray, L, vec);
    }
    return buildGrid({ width: 16, height: 16, data: new Uint8Array(256).fill(255) }, o);
  }
  const img = cb ? cropImage(s.img, cb) : s.img;
  const crop = findCrop(img, o.threshold, o.invert);
  const { lw, lh } = fitSize(crop.w, crop.h, o.quality);
  const ppm = lw / o.logoMm;
  const mx = Math.max(4, Math.round(o.marginX * ppm));
  const my = Math.max(4, Math.round(o.marginY * ppm));
  const W = lw + 2 * mx, H = lh + 2 * my, N = W * H;

  const small = resample(img, crop, lw, lh);
  const gray = new Uint8Array(N).fill(255);
  const L = new Uint8Array(N);
  for (let y = 0; y < lh; y++) {
    for (let x = 0; x < lw; x++) {
      const v = small[y * lw + x], i = (y + my) * W + x + mx;
      gray[i] = v;
      if (!crop.empty && isCut(v, o.threshold, o.invert)) L[i] = 1;
    }
  }
  return finishGrid(W, H, ppm, gray, L);
}

/** Máscaras, limpeza de pontinhos e peças soltas a partir do cinza da placa inteira. */
function finishGrid(W: number, H: number, ppm: number, gray: Uint8Array, L: Uint8Array, vec?: PathsD): Grid {
  const N = W * H;

  const lab0 = new Int32Array(N);
  // limpeza: pontinhos de corte e de PVC pequenos demais para o laser
  let r = label(L, W, H, lab0);
  const minCut = Math.max(4, Math.round((0.25 * ppm) ** 2));
  for (let i = 0; i < N; i++) if (L[i] && r.areas[lab0[i]] < minCut) L[i] = 0;
  const P0 = new Uint8Array(N);
  for (let i = 0; i < N; i++) P0[i] = L[i] ? 0 : 1;
  r = label(P0, W, H, lab0);
  const minIsl = Math.max(6, Math.round((0.5 * ppm) ** 2));
  let changed = false;
  for (let i = 0; i < N; i++) {
    if (P0[i] && lab0[i] !== lab0[0] && r.areas[lab0[i]] < minIsl) { P0[i] = 0; L[i] = 1; changed = true; }
  }
  if (changed) r = label(P0, W, H, lab0);

  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (L[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return {
    W, H, N, ppm, gray, L, P0, lab0,
    main0: lab0[0],
    islands: r.n - 1,
    lbox: x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 },
    vec,
  };
}

/**
 * Limiar automático (Otsu) e fundo escuro: separa desenho e fundo pelo histograma.
 * `invert` = a borda da imagem é quase toda escura (logo claro sobre fundo escuro).
 */
export function autoThreshold(img: GrayImage): { threshold: number; invert: boolean } {
  const hist = new Float64Array(256);
  const { width: w, height: h, data } = img;
  for (let i = 0; i < data.length; i++) hist[data[i]]++;
  const N = data.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sB = 0, wB = 0, best = 128, bv = -1;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = N - wB;
    if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > bv) { bv = v; best = t; }
  }
  // imagem praticamente de uma cor só: mantém o meio
  const threshold = bv <= 0 ? 128 : Math.min(235, Math.max(20, best + 1));
  let dark = 0, n = 0;
  const edge = (x: number, y: number) => { n++; if (data[y * w + x] < threshold) dark++; };
  for (let x = 0; x < w; x++) { edge(x, 0); edge(x, h - 1); }
  for (let y = 1; y < h - 1; y++) { edge(0, y); edge(w - 1, y); }
  return { threshold, invert: n > 0 && dark / n > 0.6 };
}
