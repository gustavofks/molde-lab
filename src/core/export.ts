import type { Grid } from './grid';
import type { TraceResult } from './trace';
import { Clipper, EndType, FillRule, JoinType, type PathsD } from '@countertype/clipper2-ts';
import { outlinePoly, placePoint, type Part, type Placed, type SheetLayout, type SheetOptions } from './sheet';
import type { Doc, MachineOptions } from './types';

export interface ExportInput {
  g: Grid;
  doc: Doc;
  trace: TraceResult;
  /** centros das bolinhas em mm */
  dots: number[];
  name: string;
}

export function plateSizeMm(g: Grid) {
  return { w: g.W / g.ppm, h: g.H / g.ppm };
}

export function outlineLenMm(g: Grid, doc: Doc): number {
  if (!doc.outline) return 0;
  const { w, h } = plateSizeMm(g);
  const r = Math.min(doc.cornerMm, w / 2, h / 2);
  return 2 * (w + h) - 8 * r + 2 * Math.PI * r;
}

/** Comprimento total de corte (mm): contornos + bolinhas + placa. */
export function cutLengthMm(x: ExportInput): number {
  return x.trace.lenPx / x.g.ppm + (x.dots.length / 2) * Math.PI * x.doc.dots.d + outlineLenMm(x.g, x.doc);
}

const esc = (s: string) => s.replace(/[<>&"']/g, '');
const f3 = (v: number) => v.toFixed(3);

/** Placa pronta para exportar (mm) a partir do resultado do editor. */
export function partFrom(x: ExportInput): Part {
  const { g, doc } = x;
  const { w, h } = plateSizeMm(g);
  const k = Math.max(0, doc.machine.kerf ?? 0) / 2;
  let loops = x.trace.loops.map((l) => l.map((v) => v / g.ppm));
  if (k > 0) loops = kerfLoops(loops, k);
  return {
    name: x.name, w, h, loops,
    dots: x.dots.slice(), dotR: Math.max(0.05, doc.dots.d / 2 - k), corner: doc.cornerMm, outline: doc.outline, outlineOff: k,
  };
}

/** Compensação do feixe: a região de corte encolhe meio kerf (o laser come o resto). Pedaço que some não é cortado. */
export function kerfLoops(loops: number[][], half: number): number[][] {
  const paths: PathsD = loops.map((l) => { const p = []; for (let i = 0; i < l.length; i += 2) p.push({ x: l[i], y: l[i + 1] }); return p; });
  const region = Clipper.unionD(paths, [], FillRule.EvenOdd, 4);
  const shrunk = Clipper.inflatePathsD(region, -half, JoinType.Miter, EndType.Polygon, 2, 4);
  return shrunk.filter((p) => p.length >= 3).map((p) => p.flatMap((q) => [q.x, q.y]));
}

/** Elementos SVG de uma placa já posicionada na chapa (coordenadas finais, sem transform). */
function plateSvg(p: Part, pl: Placed, ids: { logo: string; dots: string; plate: string }): string {
  const tp = (x: number, y: number) => placePoint(pl, p, x, y);
  const d = p.loops.map((l) => {
    let s = '';
    for (let i = 0; i < l.length; i += 2) { const [X, Y] = tp(l[i], l[i + 1]); s += `${i ? 'L' : 'M'}${f3(X)} ${f3(Y)}`; }
    return s + 'Z';
  }).join(' ');
  let out = `\n    <path id="${ids.logo}" fill-rule="evenodd" d="${d}"/>`;
  if (p.dots.length) {
    const items: string[] = [];
    for (let k = 0; k < p.dots.length; k += 2) { const [X, Y] = tp(p.dots[k], p.dots[k + 1]); items.push(`<circle cx="${f3(X)}" cy="${f3(Y)}" r="${f3(p.dotR)}"/>`); }
    out += `\n    <g id="${ids.dots}">${items.join('')}</g>`;
  }
  if (p.outline) {
    const o = p.outlineOff ?? 0;
    const w = (pl.rot ? p.h : p.w) + 2 * o, h = (pl.rot ? p.w : p.h) + 2 * o, r = p.corner > 0 ? Math.min(p.corner + o, w / 2, h / 2) : 0;
    out += `\n    <rect id="${ids.plate}" x="${f3(pl.x - o)}" y="${f3(pl.y - o)}" width="${f3(w)}" height="${f3(h)}"${r > 0 ? ` rx="${f3(r)}" ry="${f3(r)}"` : ''}/>`;
  }
  return out;
}

function svgDoc(w: number, h: number, title: string, color: string, stroke: number, body: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${f3(w)}mm" height="${f3(h)}mm" viewBox="0 0 ${f3(w)} ${f3(h)}">
  <title>${esc(title)}</title>
  <g id="corte" fill="none" stroke="${esc(color)}" stroke-width="${stroke}">${body}
  </g>
</svg>
`;
}

export function buildSVG(x: ExportInput): string {
  const p = partFrom(x);
  return svgDoc(p.w, p.h, `${x.name} - placa de corte`, x.doc.color, x.doc.stroke, plateSvg(p, { part: 0, x: 0, y: 0, rot: false }, { logo: 'logo', dots: 'bolinhas', plate: 'placa' }));
}

export function buildSheetSVG(parts: Part[], lay: SheetLayout, sheet: SheetOptions, doc: Pick<Doc, 'color' | 'stroke'>, title: string): string {
  const body = lay.placed.map((pl, k) => `\n    <g id="placa-${k + 1}">` + plateSvg(parts[pl.part], pl, { logo: `logo-${k + 1}`, dots: `bolinhas-${k + 1}`, plate: `contorno-${k + 1}` }).replace(/\n {4}/g, '\n      ') + '\n    </g>').join('');
  return svgDoc(sheet.w, sheet.h, title, doc.color, doc.stroke, body);
}

type Item = { t: 'poly'; pts: [number, number][] } | { t: 'circ'; cx: number; cy: number; r: number };

export interface Gcode {
  code: string;
  /** minutos estimados (todas as passadas) */
  minutes: number;
  contours: number;
  /** caminho de uma passada, na ordem da máquina (mm, Y para cima): deslocamento sem laser e corte */
  path: { cut: boolean; pts: [number, number][] }[];
  /** tamanho da área (mm) */
  w: number;
  h: number;
}

/**
 * G-code para GRBL em modo laser ($32=1). Origem no canto inferior esquerdo, Y para cima.
 * Ordem: contornos internos e bolinhas por vizinho mais próximo; contornos das placas por último,
 * para a placa não se soltar antes de terminar.
 */
function gcode(parts: Part[], lay: SheetLayout, W: number, Hmm: number, m: MachineOptions, header: string[]): Gcode {
  const S = Math.max(1, Math.round((m.power / 100) * m.smax));
  const Fd = Math.max(1, Math.round(m.speed));
  const n3 = (v: number) => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);
  const items: Item[] = [], outlines: Item[] = [];
  for (const pl of lay.placed) {
    const p = parts[pl.part];
    const tp = (x: number, y: number): [number, number] => { const [X, Y] = placePoint(pl, p, x, y); return [X, Hmm - Y]; };
    for (const l of p.loops) {
      const pts: [number, number][] = [];
      for (let i = 0; i < l.length; i += 2) pts.push(tp(l[i], l[i + 1]));
      items.push({ t: 'poly', pts });
    }
    for (let k = 0; k < p.dots.length; k += 2) { const [cx, cy] = tp(p.dots[k], p.dots[k + 1]); items.push({ t: 'circ', cx, cy, r: p.dotR }); }
    if (p.outline) outlines.push({ t: 'poly', pts: outlinePoly(p).map(([x, y]) => tp(x, y)) });
  }
  let px = 0, py = 0;
  const nearest = (list: Item[]) => {
    const order: Item[] = [];
    const used = new Uint8Array(list.length);
    for (let n = 0; n < list.length; n++) {
      let bi = -1, bd = Infinity;
      for (let i = 0; i < list.length; i++) {
        if (used[i]) continue;
        const it = list[i];
        const sx = it.t === 'circ' ? it.cx + it.r : it.pts[0][0];
        const sy = it.t === 'circ' ? it.cy : it.pts[0][1];
        const d = (sx - px) ** 2 + (sy - py) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
      used[bi] = 1;
      const it = list[bi];
      if (it.t === 'poly') {
        let bj = 0, bjd = Infinity;
        for (let j = 0; j < it.pts.length; j++) {
          const d = (it.pts[j][0] - px) ** 2 + (it.pts[j][1] - py) ** 2;
          if (d < bjd) { bjd = d; bj = j; }
        }
        it.pts = it.pts.slice(bj).concat(it.pts.slice(0, bj));
        px = it.pts[0][0];
        py = it.pts[0][1];
      } else { px = it.cx + it.r; py = it.cy; }
      order.push(it);
    }
    return order;
  };
  const order = [...nearest(items), ...nearest(outlines)];

  const out: string[] = [...header];
  out.push(`; Potencia ${m.power}% (S${S}) | ${Fd} mm/min | ${m.passes} passada(s)`);
  out.push('G21', 'G90', 'M5', 'G0 X0 Y0', (m.m4 ? 'M4' : 'M3') + ' S0');
  if (m.air) out.push('M8');
  let travel = 0, cut = 0, cx = 0, cy = 0;
  const path: Gcode['path'] = [];
  for (const it of order) {
    const start: [number, number] = it.t === 'circ' ? [it.cx + it.r, it.cy] : it.pts[0];
    path.push({ cut: false, pts: [path.length ? path[path.length - 1].pts.at(-1)! : [0, 0], start] });
    if (it.t === 'circ') {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 24; k++) { const a = (k / 24) * 2 * Math.PI; pts.push([it.cx + it.r * Math.cos(a), it.cy - it.r * Math.sin(a)]); }
      path.push({ cut: true, pts });
    } else path.push({ cut: true, pts: [...it.pts, it.pts[0]] });
  }
  if (path.length) path.push({ cut: false, pts: [path[path.length - 1].pts.at(-1)!, [0, 0]] });
  for (let pass = 1; pass <= m.passes; pass++) {
    out.push(`; passada ${pass}`);
    for (const it of order) {
      if (it.t === 'circ') {
        const sx = it.cx + it.r;
        travel += Math.hypot(sx - cx, it.cy - cy);
        out.push(`G0 X${n3(sx)} Y${n3(it.cy)}`);
        out.push(`G2 X${n3(sx)} Y${n3(it.cy)} I${n3(-it.r)} J0 S${S} F${Fd}`);
        cut += 2 * Math.PI * it.r;
        cx = sx;
        cy = it.cy;
      } else {
        const p = it.pts;
        travel += Math.hypot(p[0][0] - cx, p[0][1] - cy);
        out.push(`G0 X${n3(p[0][0])} Y${n3(p[0][1])}`);
        for (let j = 1; j <= p.length; j++) {
          const q = p[j % p.length], pr = p[j - 1];
          cut += Math.hypot(q[0] - pr[0], q[1] - pr[1]);
          out.push(j === 1 ? `G1 X${n3(q[0])} Y${n3(q[1])} S${S} F${Fd}` : `G1 X${n3(q[0])} Y${n3(q[1])}`);
        }
        cx = p[0][0];
        cy = p[0][1];
      }
    }
  }
  out.push('M5');
  if (m.air) out.push('M9');
  out.push('G0 X0 Y0', 'M2', '');
  return { code: out.join('\n'), minutes: cut / Fd + travel / 3000, contours: order.length, path, w: W, h: Hmm };
}

export function buildGcode(x: ExportInput): Gcode {
  const p = partFrom(x);
  return gcode([p], { placed: [{ part: 0, x: 0, y: 0, rot: false }], left: [0], usage: 1 }, p.w, p.h, x.doc.machine, [
    '; Molde Lab - ' + x.name.replace(/[\r\n;()]/g, ' '),
    `; Placa ${p.w.toFixed(1)} x ${p.h.toFixed(1)} mm | origem no canto inferior esquerdo`,
  ]);
}

export function buildSheetGcode(parts: Part[], lay: SheetLayout, sheet: SheetOptions, m: MachineOptions, title: string): Gcode {
  return gcode(parts, lay, sheet.w, sheet.h, m, [
    '; Molde Lab - chapa: ' + title.replace(/[\r\n;()]/g, ' '),
    `; Chapa ${sheet.w.toFixed(1)} x ${sheet.h.toFixed(1)} mm | ${lay.placed.length} placa(s) | origem no canto inferior esquerdo`,
  ]);
}
