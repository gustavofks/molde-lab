/**
 * SVG vetorial: leitura do atributo `d` (todos os comandos, relativos e absolutos) e das formas
 * básicas, já com a transformação do elemento. O DOM (estilo calculado, transformações, <use>)
 * fica na interface; aqui só texto e números.
 */
import { flattenFills, type Seg, type VectorSource } from './vector';

type M = number[]; // [a, b, c, d, e, f]

/** Uma forma pronta para virar preenchimento. */
export interface SvgShape {
  /** atributo `d` (formas básicas são convertidas antes com `shapeToD`) */
  d: string;
  /** transformação até o sistema do SVG raiz */
  m: M;
  evenOdd: boolean;
  lum: number;
}

const num = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;

/** Converte o `d` em segmentos M/L/C/Z (quadráticas e arcos viram cúbicas). */
export function parsePathD(d: string): Seg[] {
  const out: Seg[] = [];
  let i = 0, cmd = '';
  let cx = 0, cy = 0, sx = 0, sy = 0;
  let qx = 0, qy = 0; // último ponto de controle (para S/T)
  let prev = '';
  const skip = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
  const n = () => { skip(); num.lastIndex = i; const m = num.exec(d); if (!m) throw new Error('número esperado'); i = num.lastIndex; return +m[0]; };
  const flag = () => { skip(); const c = d[i++]; if (c !== '0' && c !== '1') throw new Error('flag'); return c === '1'; };
  const C = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => { out.push({ c: 'C', x1, y1, x2, y2, x, y }); cx = x; cy = y; };
  while (true) {
    skip();
    if (i >= d.length) break;
    if (/[a-zA-Z]/.test(d[i])) cmd = d[i++];
    else if (!cmd) throw new Error('comando esperado');
    const rel = cmd !== cmd.toUpperCase();
    const ox = rel ? cx : 0, oy = rel ? cy : 0;
    switch (cmd.toUpperCase()) {
      case 'M': {
        const x = n() + ox, y = n() + oy;
        out.push({ c: 'M', x, y }); cx = sx = x; cy = sy = y;
        cmd = rel ? 'l' : 'L'; // pares seguintes são lineto
        prev = 'M';
        continue;
      }
      case 'L': { const x = n() + ox, y = n() + oy; out.push({ c: 'L', x, y }); cx = x; cy = y; break; }
      case 'H': { const x = n() + ox; out.push({ c: 'L', x, y: cy }); cx = x; break; }
      case 'V': { const y = n() + oy; out.push({ c: 'L', x: cx, y }); cy = y; break; }
      case 'C': {
        const x1 = n() + ox, y1 = n() + oy, x2 = n() + ox, y2 = n() + oy, x = n() + ox, y = n() + oy;
        C(x1, y1, x2, y2, x, y); qx = x2; qy = y2; prev = 'C'; continue;
      }
      case 'S': {
        const r = prev === 'C';
        const x1 = r ? 2 * cx - qx : cx, y1 = r ? 2 * cy - qy : cy;
        const x2 = n() + ox, y2 = n() + oy, x = n() + ox, y = n() + oy;
        C(x1, y1, x2, y2, x, y); qx = x2; qy = y2; prev = 'C'; continue;
      }
      case 'Q': case 'T': {
        let px: number, py: number;
        if (cmd.toUpperCase() === 'Q') { px = n() + ox; py = n() + oy; }
        else { const r = prev === 'Q'; px = r ? 2 * cx - qx : cx; py = r ? 2 * cy - qy : cy; }
        const x = n() + ox, y = n() + oy;
        C(cx + (2 / 3) * (px - cx), cy + (2 / 3) * (py - cy), x + (2 / 3) * (px - x), y + (2 / 3) * (py - y), x, y);
        qx = px; qy = py; prev = 'Q'; continue;
      }
      case 'A': {
        const rx = n(), ry = n(), rot = n(), large = flag(), sweep = flag(), x = n() + ox, y = n() + oy;
        for (const c of arcToCubics(cx, cy, rx, ry, rot, large, sweep, x, y)) C(...c);
        cx = x; cy = y;
        break;
      }
      case 'Z': out.push({ c: 'Z' }); cx = sx; cy = sy; cmd = ''; prev = 'Z'; continue;
      default: throw new Error('comando desconhecido ' + cmd);
    }
    prev = cmd.toUpperCase();
  }
  return out;
}

/** Arco elíptico (SVG F.6) → cúbicas, no máximo 90° cada. */
function arcToCubics(x1: number, y1: number, rx: number, ry: number, rotDeg: number, large: boolean, sweep: boolean, x2: number, y2: number): [number, number, number, number, number, number][] {
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  const phi = (rotDeg * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy, y1p = -sin * dx + cos * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
  const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num2 / den));
  if (large === sweep) co = -co;
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / segs, k = (4 / 3) * Math.tan(step / 4);
  const pt = (t: number) => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const dv = (t: number) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  const out: [number, number, number, number, number, number][] = [];
  for (let s = 0; s < segs; s++) {
    const a = t1 + s * step, b = a + step;
    const [ax, ay] = pt(a), [bx, by] = pt(b), [dax, day] = dv(a), [dbx, dby] = dv(b);
    out.push([ax + k * dax, ay + k * day, bx - k * dbx, by - k * dby, s === segs - 1 ? x2 : bx, s === segs - 1 ? y2 : by]);
  }
  return out;
}

const r = (v: number) => +v.toFixed(6);

/** Formas básicas como `d`. Atributos em unidades do usuário (já resolvidos). */
export function shapeToD(tag: string, a: Record<string, number | string | undefined>): string {
  const g = (k: string) => +(a[k] ?? 0) || 0;
  switch (tag) {
    case 'rect': {
      const x = g('x'), y = g('y'), w = g('width'), h = g('height');
      if (w <= 0 || h <= 0) return '';
      let rx = a.rx === undefined || a.rx === 'auto' ? undefined : g('rx'), ry = a.ry === undefined || a.ry === 'auto' ? undefined : g('ry');
      if (rx === undefined) rx = ry ?? 0;
      if (ry === undefined) ry = rx;
      rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
      if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
    }
    case 'circle': case 'ellipse': {
      const cx = g('cx'), cy = g('cy'), rx = tag === 'circle' ? g('r') : g('rx'), ry = tag === 'circle' ? g('r') : g('ry');
      if (rx <= 0 || ry <= 0) return '';
      return `M${r(cx - rx)} ${cy}A${rx} ${ry} 0 1 0 ${r(cx + rx)} ${cy}A${rx} ${ry} 0 1 0 ${r(cx - rx)} ${cy}Z`;
    }
    case 'polygon': case 'polyline': {
      const pts = String(a.points ?? '').trim().split(/[\s,]+/).map(Number).filter((v) => isFinite(v));
      if (pts.length < 6) return '';
      let s = `M${pts[0]} ${pts[1]}`;
      for (let k = 2; k + 1 < pts.length; k += 2) s += `L${pts[k]} ${pts[k + 1]}`;
      return s + 'Z';
    }
  }
  return '';
}

function apply(m: M, x: number, y: number) { return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }; }

/** Formas (já com transformação e cor) → mesma origem vetorial usada pelo PDF. */
export function svgShapesToVector(shapes: SvgShape[], stats: VectorSource['stats']): VectorSource {
  const raw = shapes.map((sh) => {
    const segs = parsePathD(sh.d).map((s): Seg => {
      if (s.c === 'Z') return s;
      if (s.c === 'C') {
        const a = apply(sh.m, s.x1, s.y1), b = apply(sh.m, s.x2, s.y2), p = apply(sh.m, s.x, s.y);
        return { c: 'C', x1: a.x, y1: a.y, x2: b.x, y2: b.y, x: p.x, y: p.y };
      }
      return { c: s.c, ...apply(sh.m, s.x, s.y) };
    });
    return { segs, evenOdd: sh.evenOdd, lum: sh.lum };
  });
  const fills = flattenFills(raw);
  return { fills, stats: { ...stats, fills: fills.length } };
}
