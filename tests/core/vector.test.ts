import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  boundsOf, buildGrid, composeShape, computeResult, distribute, pdfOpsToVector, rasterize, trace, vectorTrace,
  type VectorFill, type VectorSource,
} from '../../src/core';
import { doc, idGen, loadPng } from './helpers';

const sq = (x: number, y: number, w: number, h = w) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const area = (p: { x: number; y: number }[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].x * q.y - q.x * p[i].y; }
  return a / 2;
};
const netArea = (ps: { x: number; y: number }[][]) => Math.abs(ps.reduce((s, p) => s + area(p), 0));

// códigos de operação no formato do pdf.js (valores reais do pdfjs.OPS 4.x)
const OPS = { save: 10, restore: 11, transform: 12, constructPath: 91, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19, fill: 22, eoFill: 23, stroke: 20, endPath: 28, setFillRGBColor: 59, showText: 44 };

describe('pdfOpsToVector', () => {
  it('lê retângulo, cor e transformação (Y invertido pela página)', () => {
    const fn = [OPS.setFillRGBColor, OPS.save, OPS.transform, OPS.constructPath, OPS.fill, OPS.restore];
    const args = [[0, 0, 0], [], [2, 0, 0, 2, 10, 0], [[OPS.rectangle], [0, 0, 5, 5], null], [], []];
    const v = pdfOpsToVector(fn, args, OPS, [1, 0, 0, -1, 0, 100]);
    expect(v.fills).toHaveLength(1);
    expect(v.fills[0].lum).toBe(0);
    const b = boundsOf(v.fills[0].rings)!;
    expect(b).toEqual({ x0: 10, y0: 90, x1: 20, y1: 100 });
  });

  it('achata curva com erro pequeno (círculo de 4 Béziers)', () => {
    const k = 0.5523 * 50;
    const path = [OPS.moveTo, OPS.curveTo, OPS.curveTo, OPS.curveTo, OPS.curveTo, OPS.closePath];
    const c = [50, 0, 50, k, k, 50, 0, 50, -k, 50, -50, k, -50, 0, -50, -k, -k, -50, 0, -50, k, -50, 50, -k, 50, 0];
    const v = pdfOpsToVector([OPS.constructPath, OPS.fill], [[path, c, null], []], OPS, [1, 0, 0, 1, 0, 0]);
    const ring = v.fills[0].rings[0];
    expect(ring.length).toBeGreaterThan(40);
    expect(Math.abs(area(ring))).toBeCloseTo(Math.PI * 2500, -1);
  });

  it('conta traço e texto (que não viram vetor)', () => {
    const v = pdfOpsToVector([OPS.constructPath, OPS.stroke, OPS.showText], [[[OPS.rectangle], [0, 0, 1, 1], null], [], []], OPS, [1, 0, 0, 1, 0, 0]);
    expect(v.stats).toMatchObject({ strokes: 1, text: 1, fills: 0 });
  });
});

describe('composeShape', () => {
  const f = (rings: { x: number; y: number }[][], lum = 0, evenOdd = false): VectorFill => ({ rings, lum, evenOdd });

  it('modelo do pintor: preto soma, branco apaga', () => {
    const s = composeShape([f([sq(0, 0, 10)]), f([sq(3, 3, 4)], 255)], 128, false);
    expect(netArea(s)).toBeCloseTo(100 - 16, 3);
  });

  it('não-zero com furo em sentido contrário (letra O)', () => {
    const s = composeShape([f([sq(0, 0, 10), sq(3, 3, 4).reverse()])], 128, false);
    expect(netArea(s)).toBeCloseTo(84, 3);
  });

  it('par-ímpar fura mesmo com o mesmo sentido', () => {
    expect(netArea(composeShape([f([sq(0, 0, 10), sq(3, 3, 4)], 0, true)], 128, false))).toBeCloseTo(84, 3);
    expect(netArea(composeShape([f([sq(0, 0, 10), sq(3, 3, 4)], 0, false)], 128, false))).toBeCloseTo(100, 3);
  });

  it('inverter: o claro vira corte', () => {
    const s = composeShape([f([sq(0, 0, 10)]), f([sq(3, 3, 4)], 255)], 128, true);
    expect(netArea(s)).toBeCloseTo(16, 3);
  });

  it('fundo branco da página não atrapalha', () => {
    const s = composeShape([f([sq(-50, -50, 200)], 255), f([sq(0, 0, 10)])], 128, false);
    expect(netArea(s)).toBeCloseTo(100, 3);
  });
});

describe('rasterize', () => {
  it('cobertura soma a área (com bordas parciais)', () => {
    const g = rasterize([sq(2.25, 1.5, 5.5, 3)], 10, 6);
    const cov = Array.from(g).reduce((s, v) => s + (255 - v) / 255, 0);
    expect(cov).toBeCloseTo(16.5, 1);
  });
});

describe('logo vetorial de exemplo (MOLDE LAB)', () => {
  const v: VectorSource = JSON.parse(readFileSync('src/examples/molde-lab.vec.json', 'utf8'));
  const src = { kind: 'vector' as const, ...v };

  it('mesma placa e mesmas peças soltas que a imagem', () => {
    const d = doc();
    const gv = buildGrid(src, d), gr = buildGrid(loadPng('tests/fixtures/molde-lab.png'), d);
    expect(gv.islands).toBe(5);
    expect(gv.W / gv.ppm).toBeCloseTo(gr.W / gr.ppm, 0);
    expect(gv.H / gv.ppm).toBeCloseTo(gr.H / gr.ppm, 0);
    expect(gv.vec!.length).toBeGreaterThan(10);
  });

  it('corte vetorial com estilo Estêncil: tudo preso e contorno parecido com o do raster', () => {
    const d = doc();
    const g = buildGrid(src, d);
    d.lines = distribute(g, d, idGen());
    const r = computeResult(g, d);
    expect(r.loose).toBe(0);
    const vt = vectorTrace(g, r, d), rt = trace(r.Pf, g.W, g.H, true);
    expect(vt.loops.length).toBeGreaterThan(30);
    expect(Math.abs(vt.lenPx - rt.lenPx) / rt.lenPx).toBeLessThan(0.08);
  });

  it('filete livre e liga/desliga entram no corte vetorial', () => {
    const d = doc();
    const g = buildGrid(src, d);
    d.lines = distribute(g, d, idGen());
    const base = vectorTrace(g, computeResult(g, d), d);
    // filete livre vertical cruzando o "M"
    const tx = (g.lbox!.x0 + 0.02 * (g.lbox!.x1 - g.lbox!.x0)) / g.ppm;
    d.bridges = [{ id: 99, x1: tx, y1: 0, x2: tx, y2: g.H / g.ppm, w: 1 }];
    const withBridge = vectorTrace(g, computeResult(g, d), d);
    expect(withBridge.loops.length).toBeGreaterThan(base.loops.length);
  });
});

describe('recorte no vetor', () => {
  const v: VectorSource = JSON.parse(readFileSync('src/examples/molde-lab.vec.json', 'utf8'));
  it('só o "M" (sem miolo) e o logo inteiro com 5', () => {
    const src = { kind: 'vector' as const, ...v };
    expect(buildGrid(src, doc()).islands).toBe(5);
    expect(buildGrid(src, doc({ crop: { x0: 0, y0: 0, x1: 0.14, y1: 1 } })).islands).toBe(0);
  });
});
