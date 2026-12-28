import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultDoc, makeProject, maxId, parseProject, settingsOf, upgradeDoc, type VectorSource } from '../../src/core';

const vec: VectorSource = JSON.parse(readFileSync('src/examples/molde-lab.vec.json', 'utf8'));

describe('projeto (.corta.json)', () => {
  it('ida e volta com logo vetorial e ajustes', () => {
    const d = defaultDoc();
    d.lines = [{ id: 3, d: -4, t: 4.4 }];
    d.bridges = [{ id: 9, x1: 1, y1: 2, x2: 3, y2: 4, w: 2, auto: true }];
    d.machine.power = 70;
    const p = parseProject(JSON.stringify(makeProject('MOLDE LAB', d, { kind: 'vector', ...vec })));
    expect(p.nome).toBe('MOLDE LAB');
    expect(p.doc.lines).toEqual(d.lines);
    expect(p.doc.bridges).toEqual(d.bridges);
    expect(p.doc.machine.power).toBe(70);
    expect(p.fonte.tipo).toBe('vetor');
    expect(maxId(p.doc)).toBe(9);
  });

  it('projeto antigo ganha os campos novos com o padrão', () => {
    const d = upgradeDoc({ bands: 5, machine: { power: 50 } } as never);
    expect(d.bands).toBe(5);
    expect(d.machine.power).toBe(50);
    expect(d.machine.speed).toBe(defaultDoc().machine.speed);
    expect(d.minPvc).toBe(defaultDoc().minPvc);
    expect(d.lines).toEqual([]);
  });

  it('recusa arquivo que não é projeto', () => {
    expect(() => parseProject('{"a":1}')).toThrow(/não é um projeto/);
    expect(() => parseProject('isso não é json')).toThrow(/JSON inválido/);
    const p = makeProject('x', defaultDoc(), { kind: 'vector', ...vec });
    expect(() => parseProject(JSON.stringify({ ...p, versao: 99 }))).toThrow(/versão mais nova/);
    expect(() => parseProject(JSON.stringify({ ...p, fonte: { tipo: 'imagem', png: 'http://x' } }))).toThrow(/sem o logo/);
  });

  it('padrão guarda configurações sem o desenho', () => {
    const d = defaultDoc();
    d.lines = [{ id: 1, d: 0, t: 2 }];
    d.marginX = 20;
    const st = settingsOf(d);
    expect(st.marginX).toBe(20);
    expect('lines' in st || 'bridges' in st || 'overrides' in st).toBe(false);
  });
});
