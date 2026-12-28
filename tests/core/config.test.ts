import { describe, expect, it } from 'vitest';
import { EXAMPLES, MACHINES, MATERIALS, PRESETS } from '../../src/config';
import { buildGrid, computeResult, defaultDoc, distribute, letterBridges } from '../../src/core';
import { doc, idGen } from './helpers';

describe('configuração (src/config)', () => {
  it('a de fábrica usa o primeiro estilo, máquina e material', () => {
    const d = defaultDoc();
    expect(d).toMatchObject(Object.values(PRESETS)[0].apply);
    expect(d.machine).toMatchObject({ ...Object.values(MACHINES)[0].machine, ...Object.values(MATERIALS)[0].cut });
    expect(d.sheet).toMatchObject(Object.values(MACHINES)[0].bed);
    expect(d).toMatchObject(Object.values(MATERIALS)[0].limits);
  });

  it('mantém os valores de fábrica conhecidos', () => {
    expect(defaultDoc()).toMatchObject({
      logoMm: 296, bands: 3, thick: 4.4, minPvc: 1, minCut: 0.5,
      machine: { power: 100, speed: 300, passes: 2, smax: 1000, m4: true, kerf: 0, air: false },
      sheet: { w: 400, h: 400, gap: 4, margin: 5, rotate: true },
    });
  });

  it('cada chamada devolve um doc novo', () => {
    defaultDoc().machine.power = 1;
    expect(defaultDoc().machine.power).toBe(100);
  });

  it('exemplos têm ids únicos', () => {
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length);
  });

  for (const ex of EXAMPLES) {
    if (ex.kind !== 'vector') continue;
    for (const [key, p] of Object.entries(PRESETS)) {
      it(`${ex.name} com estilo ${key}: nada cai`, () => {
        const d = doc(p.apply);
        const g = buildGrid({ kind: 'vector', fills: ex.fills, stats: { fills: ex.fills.length, strokes: 0, text: 0, images: 0 } }, d);
        d.lines = distribute(g, d, idGen());
        if (d.distMode === 'letter') d.bridges = letterBridges(g, d, idGen());
        expect(computeResult(g, d).loose).toBe(0);
      });
    }
  }
});
