import { describe, expect, it } from 'vitest';
import { composeShape, parsePathD, shapeToD, svgShapesToVector } from '../../src/core';

const I = [1, 0, 0, 1, 0, 0];
const area = (ps: { x: number; y: number }[][]) => Math.abs(ps.reduce((s, p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].x * q.y - q.x * p[i].y; }
  return s + a / 2;
}, 0));
const shapeArea = (d: string, m = I, evenOdd = false) => area(composeShape(svgShapesToVector([{ d, m, evenOdd, lum: 0 }], { fills: 0, strokes: 0, text: 0, images: 0 }).fills, 128, false));

describe('caminho SVG', () => {
  it('comandos absolutos e relativos, H/V, lineto implícito', () => {
    expect(shapeArea('M0 0 L10 0 L10 10 L0 10 Z')).toBeCloseTo(100, 6);
    expect(shapeArea('m0 0 10 0 0 10 -10 0z')).toBeCloseTo(100, 6);
    expect(shapeArea('M0,0H10V10H0Z')).toBeCloseTo(100, 6);
    expect(shapeArea('M0-0h1e1v1e1h-10z')).toBeCloseTo(100, 6);
  });

  it('números colados (1.5.5, -1-2)', () => {
    const s = parsePathD('M1.5.5L-1-2');
    expect(s).toEqual([{ c: 'M', x: 1.5, y: 0.5 }, { c: 'L', x: -1, y: -2 }]);
  });

  it('arcos: círculo pela forma básica', () => {
    expect(shapeArea(shapeToD('circle', { cx: 50, cy: 50, r: 20 }))).toBeCloseTo(Math.PI * 400, 0);
    expect(shapeArea(shapeToD('ellipse', { cx: 0, cy: 0, rx: 30, ry: 10 }))).toBeCloseTo(Math.PI * 300, 0);
  });

  it('retângulo com canto e polígono', () => {
    const rr = shapeArea(shapeToD('rect', { x: 0, y: 0, width: 40, height: 20, rx: 5 }));
    expect(rr).toBeCloseTo(800 - (4 - Math.PI) * 25, 0);
    expect(shapeArea(shapeToD('polygon', { points: '0,0 10,0 10,10' }))).toBeCloseTo(50, 6);
  });

  it('quadrática e S suave', () => {
    // parábola fechada pela base: área = 2/3 · base · altura
    expect(shapeArea('M0 0Q50 100 100 0Z')).toBeCloseTo((2 / 3) * 100 * 50, 0);
    expect(() => parsePathD('M0 0C10 0 10 10 0 10S-10 0 0 0Z')).not.toThrow();
  });

  it('transformação é aplicada (escala 2 = área ×4)', () => {
    expect(shapeArea('M0 0H10V10H0Z', [2, 0, 0, 2, 5, 5])).toBeCloseTo(400, 6);
  });

  it('furo por evenodd', () => {
    expect(shapeArea('M0 0H10V10H0Z M3 3H7V7H3Z', I, true)).toBeCloseTo(84, 6);
  });
});
