import type { Grid } from './grid';
import type { DotsOptions } from './types';

/**
 * Fundo de bolinhas (furos redondos) no PVC em volta do logo.
 * Retorna os centros em mm: [x0, y0, x1, y1, ...].
 * Uma bolinha só entra se o círculo (raio + folga) couber inteiro no PVC final.
 */
export function computeDots(g: Grid, Pf: Uint8Array, D: DotsOptions): number[] {
  const out: number[] = [];
  if (!D.on) return out;
  const { W, H, N, ppm } = g;
  const Wmm = W / ppm, Hmm = H / ppm, r = D.d / 2, p = Math.max(D.d + 0.1, D.p);
  const e = D.e + r;
  if (Wmm - 2 * e < 0 || Hmm - 2 * e < 0) return out;
  const nxC = Math.floor((Wmm - 2 * e) / p), nyC = Math.floor((Hmm - 2 * e) / p);
  const x0 = (Wmm - nxC * p) / 2, y0 = (Hmm - nyC * p) / 2;
  const R = (r + D.c) * ppm, R2 = R * R, Ri = Math.ceil(R);
  const offs: number[] = [];
  for (let dy = -Ri; dy <= Ri; dy++) for (let dx = -Ri; dx <= Ri; dx++) if (dx * dx + dy * dy <= R2) offs.push(dy * W + dx);
  for (let j = 0; j <= nyC; j++) {
    const shift = D.stagger && j % 2 ? p / 2 : 0;
    for (let i = 0; i <= nxC; i++) {
      const cxm = x0 + i * p + shift, cym = y0 + j * p;
      if (cxm > Wmm - e + 1e-6) continue;
      const gx = cxm * ppm, gy = cym * ppm;
      if (D.box && g.lbox) {
        const b = g.lbox;
        if (gx > b.x0 - R && gx < b.x1 + R && gy > b.y0 - R && gy < b.y1 + R) continue;
      }
      const ci = Math.round(gy) * W + Math.round(gx);
      let ok = true;
      for (let k = 0; k < offs.length; k++) {
        const q = ci + offs[k];
        if (q < 0 || q >= N || !Pf[q]) { ok = false; break; }
      }
      if (ok) out.push(cxm, cym);
    }
  }
  return out;
}
