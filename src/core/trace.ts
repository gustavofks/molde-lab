/**
 * Vetorização da máscara final: marching squares sobre os pixels de corte (Pf = 0),
 * depois suavização de Chaikin (opcional) e simplificação de Ramer–Douglas–Peucker.
 * Cada contorno sai fechado, em pixels: [x0, y0, x1, y1, ...].
 */
export interface TraceResult {
  loops: number[][];
  /** comprimento total dos contornos em pixels */
  lenPx: number;
  /** só no vetor: área dos filetes sobre o desenho (para desenhar nítido na tela) */
  bridges?: number[][];
}

function rdp(xs: number[], ys: number[], eps: number): Uint8Array {
  const n = xs.length, keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const st = [0, n - 1];
  while (st.length) {
    const b = st.pop()!, a = st.pop()!;
    const ax = xs[a], ay = ys[a], dx = xs[b] - ax, dy = ys[b] - ay, l = Math.hypot(dx, dy);
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = l < 1e-6 ? Math.hypot(xs[i] - ax, ys[i] - ay) : Math.abs((xs[i] - ax) * dy - (ys[i] - ay) * dx) / l;
      if (d > md) { md = d; mi = i; }
    }
    if (mi > 0 && md > eps) { keep[mi] = 1; st.push(a, mi, mi, b); }
  }
  return keep;
}

export function trace(Pf: Uint8Array, W: number, H: number, smooth: boolean): TraceResult {
  const N = W * H, E = 2 * N;
  // cada ponto de cruzamento numa aresta tem exatamente dois vizinhos
  const nbA = new Int32Array(E).fill(-1), nbB = new Int32Array(E).fill(-1);
  const link = (a: number, b: number) => { if (nbA[a] < 0) nbA[a] = b; else nbB[a] = b; };
  const seg = (a: number, b: number) => { link(a, b); link(b, a); };
  for (let y = 0; y < H - 1; y++) {
    const r = y * W, r2 = r + W;
    for (let x = 0; x < W - 1; x++) {
      const c = (Pf[r + x] ? 0 : 1) | (Pf[r + x + 1] ? 0 : 2) | (Pf[r2 + x + 1] ? 0 : 4) | (Pf[r2 + x] ? 0 : 8);
      if (c === 0 || c === 15) continue;
      const T = (r + x) * 2, B = (r2 + x) * 2, Lk = (r + x) * 2 + 1, R = (r + x + 1) * 2 + 1;
      switch (c) {
        case 1: case 14: seg(Lk, T); break;
        case 2: case 13: seg(T, R); break;
        case 3: case 12: seg(Lk, R); break;
        case 4: case 11: seg(R, B); break;
        case 5: seg(T, R); seg(Lk, B); break; // diagonal de corte conectada
        case 6: case 9: seg(T, B); break;
        case 7: case 8: seg(Lk, B); break;
        case 10: seg(Lk, T); seg(R, B); break;
      }
    }
  }
  const vis = new Uint8Array(E);
  const raw: [number[], number[]][] = [];
  for (let k = 0; k < E; k++) {
    if (nbA[k] < 0 || vis[k]) continue;
    const xs: number[] = [], ys: number[] = [];
    let prev = -1, cur = k;
    for (;;) {
      vis[cur] = 1;
      const idx = cur >> 1, x = idx % W, y = (idx / W) | 0;
      if ((cur & 1) === 0) { xs.push(x + 1); ys.push(y + 0.5); } else { xs.push(x + 0.5); ys.push(y + 1); }
      let nx = nbA[cur];
      if (nx === prev) nx = nbB[cur];
      if (nx < 0 || vis[nx]) break;
      prev = cur;
      cur = nx;
    }
    if (xs.length >= 4) raw.push([xs, ys]);
  }
  const loops: number[][] = [];
  let lenPx = 0;
  for (let [xs, ys] of raw) {
    if (smooth) {
      const n = xs.length, X: number[] = [], Y: number[] = [];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        X.push(0.75 * xs[i] + 0.25 * xs[j], 0.25 * xs[i] + 0.75 * xs[j]);
        Y.push(0.75 * ys[i] + 0.25 * ys[j], 0.25 * ys[i] + 0.75 * ys[j]);
      }
      xs = X;
      ys = Y;
    }
    xs.push(xs[0]);
    ys.push(ys[0]);
    const keep = rdp(xs, ys, smooth ? 0.3 : 0.45);
    const pts: number[] = [];
    for (let i = 0; i < xs.length - 1; i++) if (keep[i]) pts.push(xs[i], ys[i]);
    if (pts.length < 6) continue;
    for (let i = 2; i < pts.length; i += 2) lenPx += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    lenPx += Math.hypot(pts[0] - pts[pts.length - 2], pts[1] - pts[pts.length - 1]);
    loops.push(pts);
  }
  return { loops, lenPx };
}
