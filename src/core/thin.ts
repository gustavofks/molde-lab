/**
 * Traço fino demais: PVC estreito (quebra ao manusear ou passar silicone) e corte estreito
 * (o laser junta as bordas e o silicone não passa).
 *
 * Método: abertura morfológica com disco de diâmetro `min`. O que some na abertura é mais
 * estreito que `min`. Pedacinhos (cantos vivos, pontas de letra) são ignorados: só conta
 * mancha com área de pelo menos `2·min²`.
 */
import type { Grid } from './grid';
import { label } from './label';

export interface ThinSpot {
  kind: 'pvc' | 'cut';
  /** caixa em mm (canto superior esquerdo da placa) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** largura aproximada do trecho mais fino (mm) */
  width: number;
}

export interface ThinResult {
  /** 1 = PVC fino, 2 = corte fino */
  mask: Uint8Array;
  spots: ThinSpot[];
}

const INF = 1e20;

/** Transformada de distância euclidiana exata 1D (Felzenszwalb & Huttenlocher), in-place em f. */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
  for (let q = 0; q < n; q++) f[q] = d[q];
}

/** Distância² de cada pixel ao pixel mais perto com `src[i] === 1`. */
export function distSq(src: Uint8Array, W: number, H: number): Float64Array {
  const out = new Float64Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = src[i] ? 0 : INF;
  const n = Math.max(W, H);
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = out[y * W + x];
    edt1d(f, H, d, v, z);
    for (let y = 0; y < H; y++) out[y * W + x] = f[y];
  }
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (let x = 0; x < W; x++) f[x] = out[r + x];
    edt1d(f, W, d, v, z);
    for (let x = 0; x < W; x++) out[r + x] = f[x];
  }
  return out;
}

/** Pixels de `R` mais estreitos que `minPx` (fora da abertura com disco de diâmetro minPx). */
export function thinPart(R: Uint8Array, W: number, H: number, minPx: number, withWidth = false): { thin: Uint8Array; half?: Float64Array } {
  const N = W * H, rad = minPx / 2;
  if (!withWidth && rad + 0.5 <= 3) return thinSmall(R, W, H, (rad + 0.5) ** 2);
  const notR = new Uint8Array(N);
  for (let i = 0; i < N; i++) notR[i] = R[i] ? 0 : 1;
  // a borda da imagem também é borda da peça
  const toOut = distSq(notR, W, H);
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
    const b = Math.min(x + 1, y + 1, W - x, H - y);
    const i = y * W + x;
    if (b * b < toOut[i]) toOut[i] = b * b;
  }
  const E = new Uint8Array(N);
  const er = (rad + 0.5) ** 2;
  for (let i = 0; i < N; i++) if (R[i] && toOut[i] > er) E[i] = 1;
  const toE = distSq(E, W, H);
  const thin = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (R[i] && toE[i] > er) thin[i] = 1;
  return { thin, half: toOut };
}

/** Mesma abertura com disco pequeno (até 3 px): erosão e dilatação diretas, bem mais rápidas que a EDT. */
function thinSmall(R: Uint8Array, W: number, H: number, er: number): { thin: Uint8Array } {
  const N = W * H, ri = Math.floor(Math.sqrt(er));
  const off: [number, number][] = [];
  for (let dy = -ri; dy <= ri; dy++) for (let dx = -ri; dx <= ri; dx++) if ((dx || dy) && dx * dx + dy * dy <= er) off.push([dx, dy]);
  const E = new Uint8Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0, i = y * W; x < W; x++, i++) {
      if (!R[i]) continue;
      let ok = x >= ri && y >= ri && x < W - ri && y < H - ri;
      for (let k = 0; ok && k < off.length; k++) if (!R[i + off[k][1] * W + off[k][0]]) ok = false;
      if (!ok && !(x >= ri && y >= ri && x < W - ri && y < H - ri)) {
        // perto da borda da imagem: fora conta como borda da peça
        ok = true;
        for (const [dx, dy] of off) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H || !R[Y * W + X]) { ok = false; break; } }
      }
      if (ok) E[i] = 1;
    }
  }
  const thin = new Uint8Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0, i = y * W; x < W; x++, i++) {
      if (!R[i] || E[i]) continue;
      let near = false;
      for (let k = 0; k < off.length && !near; k++) {
        const X = x + off[k][0], Y = y + off[k][1];
        if (X >= 0 && Y >= 0 && X < W && Y < H && E[Y * W + X]) near = true;
      }
      if (!near) thin[i] = 1;
    }
  }
  return { thin };
}

export function thinSpots(g: Grid, Pf: Uint8Array, minPvcMm: number, minCutMm: number): ThinResult {
  const { W, H, N, ppm } = g;
  const mask = new Uint8Array(N);
  const spots: ThinSpot[] = [];
  const lab = new Int32Array(N);
  const run = (kind: 'pvc' | 'cut', minMm: number) => {
    if (!(minMm > 0)) return;
    const R = new Uint8Array(N);
    for (let i = 0; i < N; i++) R[i] = (kind === 'pvc' ? Pf[i] : !Pf[i]) ? 1 : 0;
    const { thin, half } = thinPart(R, W, H, minMm * ppm, true);
    const r = label(thin, W, H, lab);
    // mancha pequena (canto vivo, ponta de letra) não conta
    const minArea = 2 * (minMm * ppm) ** 2;
    const box = Array.from({ length: r.n }, () => ({ x0: W, y0: H, x1: -1, y1: -1, wmax: 0 }));
    for (let i = 0; i < N; i++) {
      if (!thin[i]) continue;
      const l = lab[i], b = box[l], x = i % W, y = (i / W) | 0;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      if (half && half[i] > b.wmax) b.wmax = half[i];
    }
    for (let l = 0; l < r.n; l++) {
      if (r.areas[l] < minArea) continue;
      const b = box[l];
      spots.push({
        kind, x: b.x0 / ppm, y: b.y0 / ppm, w: (b.x1 + 1 - b.x0) / ppm, h: (b.y1 + 1 - b.y0) / ppm,
        width: Math.max(0.05, (2 * Math.sqrt(b.wmax) - 1) / ppm),
      });
      const v = kind === 'pvc' ? 1 : 2;
      for (let i = 0; i < N; i++) if (thin[i] && lab[i] === l) mask[i] = v;
    }
  };
  run('pvc', minPvcMm);
  run('cut', minCutMm);
  spots.sort((a, b) => a.width - b.width);
  return { mask, spots };
}
