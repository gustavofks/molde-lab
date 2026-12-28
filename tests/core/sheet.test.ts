import { describe, expect, it } from 'vitest';
import { buildSheetGcode, buildSheetSVG, kerfLoops, layoutSheet, maxCopies, outlinePoly, placePoint, type Part, type SheetOptions } from '../../src/core';

const part = (w: number, h: number, name = 'p'): Part => ({
  name, w, h, loops: [[2, 2, w - 2, 2, w - 2, h - 2, 2, h - 2]], dots: [], dotR: 0.65, corner: 0, outline: true,
});
const sheet = (o: Partial<SheetOptions> = {}): SheetOptions => ({ w: 600, h: 400, gap: 5, margin: 5, rotate: true, ...o });

const overlap = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

describe('chapa', () => {
  it('placas não se sobrepõem, respeitam espaço e margem', () => {
    const parts = [part(362, 45), part(120, 80)];
    const o = sheet();
    const lay = layoutSheet(parts, [6, 4], o);
    const rects = lay.placed.map((pl) => {
      const p = parts[pl.part], w = pl.rot ? p.h : p.w, h = pl.rot ? p.w : p.h;
      return [pl.x, pl.y, pl.x + w, pl.y + h];
    });
    for (const r of rects) {
      expect(r[0]).toBeGreaterThanOrEqual(o.margin - 1e-9);
      expect(r[1]).toBeGreaterThanOrEqual(o.margin - 1e-9);
      expect(r[2]).toBeLessThanOrEqual(o.w - o.margin + 1e-9);
      expect(r[3]).toBeLessThanOrEqual(o.h - o.margin + 1e-9);
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      expect(overlap([a[0] - o.gap / 2, a[1] - o.gap / 2, a[2] + o.gap / 2, a[3] + o.gap / 2], [b[0] - o.gap / 2, b[1] - o.gap / 2, b[2] + o.gap / 2, b[3] + o.gap / 2])).toBe(false);
    }
    expect(lay.placed.length + lay.left.reduce((s, v) => s + v, 0)).toBe(10);
  });

  it('girar 90° encaixa mais placas', () => {
    const p = [part(362, 45)];
    const sem = maxCopies(p[0], sheet({ rotate: false }));
    const com = maxCopies(p[0], sheet({ rotate: true }));
    expect(sem).toBe(7);
    expect(com).toBeGreaterThan(sem);
  });

  it('placa maior que a chapa não entra', () => {
    const lay = layoutSheet([part(700, 50)], [1], sheet({ rotate: false }));
    expect(lay.placed).toHaveLength(0);
    expect(lay.left).toEqual([1]);
  });

  it('giro leva o ponto para o lugar certo', () => {
    const p = part(100, 20);
    expect(placePoint({ part: 0, x: 10, y: 10, rot: false }, p, 5, 3)).toEqual([15, 13]);
    // girada: largura vira 20, altura 100; canto (0,0) da placa vai para (x+20, y)
    expect(placePoint({ part: 0, x: 10, y: 10, rot: true }, p, 0, 0)).toEqual([30, 10]);
    expect(placePoint({ part: 0, x: 10, y: 10, rot: true }, p, 100, 20)).toEqual([10, 110]);
  });

  it('SVG e G-code da chapa: um grupo por placa, contornos por último', () => {
    const parts = [part(100, 30)];
    const o = sheet({ w: 220, h: 80 });
    const lay = layoutSheet(parts, [4], o);
    expect(lay.placed).toHaveLength(4);
    const svg = buildSheetSVG(parts, lay, o, { color: '#FF0000', stroke: 0.1 }, 'teste');
    expect(svg.match(/<g id="placa-\d+">/g)).toHaveLength(4);
    expect(svg).toContain('width="220.000mm"');
    const gc = buildSheetGcode(parts, lay, o, { power: 100, speed: 300, passes: 1, smax: 1000, m4: true }, 'teste');
    expect(gc.contours).toBe(8);
    // 8 contornos (4 internos + 4 de placa), cada um começa com um G0
    const moves = gc.code.split('\n').filter((l) => l.startsWith('G0 X'));
    expect(moves).toHaveLength(8 + 2); // + ida e volta da origem
  });
});

describe('kerf e ar', () => {
  it('furo encolhe meio kerf de cada lado; contorno da placa cresce', () => {
    const loops = kerfLoops([[0, 0, 10, 0, 10, 10, 0, 10]], 0.1);
    let a = 0;
    const l = loops[0];
    for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; a += l[i] * l[j + 1] - l[j] * l[i + 1]; }
    expect(Math.abs(a / 2)).toBeCloseTo(9.8 * 9.8, 3);
    const o = outlinePoly({ w: 100, h: 50, corner: 0, outlineOff: 0.1 });
    expect(o[0]).toEqual([-0.1, -0.1]);
    expect(o[2][0]).toBeCloseTo(100.1, 9);
    expect(o[2][1]).toBeCloseTo(50.1, 9);
  });

  it('detalhe menor que o kerf some do corte', () => {
    expect(kerfLoops([[0, 0, 0.15, 0, 0.15, 5, 0, 5]], 0.1)).toEqual([]);
  });

  it('ar: M8 no começo e M9 no fim', () => {
    const p = part(100, 30);
    const lay = layoutSheet([p], [1], sheet({ w: 120, h: 50 }));
    const gc = buildSheetGcode([p], lay, sheet({ w: 120, h: 50 }), { power: 100, speed: 300, passes: 1, smax: 1000, m4: true, air: true }, 't').code.split('\n');
    expect(gc.indexOf('M8')).toBeGreaterThan(gc.indexOf('M4 S0'));
    expect(gc.slice(-5)).toEqual(['M5', 'M9', 'G0 X0 Y0', 'M2', '']);
  });
});

describe('caminho da prévia', () => {
  it('segue a ordem do G-code: desloca, corta, e o contorno da placa é o último corte', () => {
    const p = part(100, 30);
    const o = sheet({ w: 120, h: 50 });
    const gc = buildSheetGcode([p], layoutSheet([p], [1], o), o, { power: 100, speed: 300, passes: 1, smax: 1000, m4: true }, 't');
    expect(gc.path[0].cut).toBe(false);
    expect(gc.path.filter((m) => m.cut)).toHaveLength(2);
    const lastCut = gc.path.filter((m) => m.cut).at(-1)!;
    expect(lastCut.pts).toHaveLength(5); // retângulo da placa, fechado
    expect(gc.w).toBe(120);
    expect(gc.path.at(-1)!.pts.at(-1)).toEqual([0, 0]); // volta para a origem
  });
});
