import { describe, expect, it } from 'vitest';
import {
  autoBridgeAt, autoThreshold, buildGcode, buildGrid, buildSVG, computeResult, cutLengthMm, distribute, label, letterBridges, thinPart, thinSpots, trace,
} from '../../src/core';
import { doc, idGen, loadPng, paint, rect, ring } from './helpers';

// "O" (anel) + "I" (barra): o miolo do O é a única peça que cai.
const OI = () => paint(300, 200, ring(100, 100, 40, 70), rect(200, 30, 230, 170));
const gridOpts = (o = {}) => ({ logoMm: 100, marginX: 10, marginY: 10, quality: 400, threshold: 128, invert: false, ...o });

describe('label', () => {
  it('conta componentes 4-conexos', () => {
    const W = 5, H = 3;
    const m = new Uint8Array([1, 1, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 1, 0, 1]);
    const r = label(m, W, H, new Int32Array(W * H));
    expect(r.n).toBe(4);
    expect(r.areas.reduce((a, b) => a + b)).toBe(8);
  });
});

describe('buildGrid', () => {
  it('acha o miolo do O como peça solta e recorta o desenho', () => {
    const g = buildGrid(OI(), gridOpts());
    expect(g.islands).toBe(1);
    expect(g.ppm).toBeCloseTo(400 / 100, 5);
    expect(g.lbox).not.toBeNull();
    // margem de 10 mm em volta
    expect(g.lbox!.x0).toBeGreaterThanOrEqual(Math.round(10 * g.ppm) - 1);
  });

  it('inverter troca desenho e fundo', () => {
    const img = paint(100, 100, (x, y) => !(x > 30 && x < 70 && y > 30 && y < 70));
    const g = buildGrid(img, gridOpts({ invert: true, logoMm: 40 }));
    expect(g.L.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('distribute', () => {
  it('modo faixas: n faixas dão n-1 linhas, ancoradas no topo e na base do desenho', () => {
    const g = buildGrid(OI(), gridOpts());
    const lines = distribute(g, { angle: 0, distMode: 'count', bands: 5, spacing: 10, thick: 2, ensure: false }, idGen());
    expect(lines).toHaveLength(4);
    const gaps = lines.slice(1).map((l, i) => l.d - lines[i].d);
    for (const gp of gaps) expect(gp).toBeCloseTo(gaps[0], 1);
  });

  it('garantir que nada caia: põe linha quando nenhuma cruza a peça', () => {
    const img = paint(300, 200, ring(100, 100, 10, 30), rect(200, 10, 230, 190));
    const g = buildGrid(img, gridOpts());
    // 2 faixas: o filete fica no meio, que cruza o O; com 1 faixa não há linha nenhuma
    const none = distribute(g, { angle: 0, distMode: 'count', bands: 1, spacing: 10, thick: 2, ensure: false }, idGen());
    const ensured = distribute(g, { angle: 0, distMode: 'count', bands: 1, spacing: 10, thick: 2, ensure: true }, idGen());
    expect(none).toHaveLength(0);
    expect(ensured.length).toBeGreaterThan(0);
  });
});

describe('computeResult', () => {
  const g = buildGrid(OI(), gridOpts());
  const lines = distribute(g, { angle: 0, distMode: 'count', bands: 3, spacing: 10, thick: 3, ensure: true }, idGen());

  it('sem linhas o miolo cai', () => {
    const r = computeResult(g, doc({ lines: [] }));
    expect(r.loose).toBe(1);
  });

  it('estêncil segura tudo', () => {
    const r = computeResult(g, doc({ lines }));
    expect(r.loose).toBe(0);
    expect(r.nFiletes).toBeGreaterThan(0);
  });

  it('"só onde precisa" tira os filetes do I', () => {
    const full = computeResult(g, doc({ lines, mode: 'full' }));
    const need = computeResult(g, doc({ lines, mode: 'needed' }));
    expect(need.loose).toBe(0);
    expect(need.nFiletes).toBeLessThan(full.nFiletes);
  });

  it('desligar um filete (override) volta a soltar a peça quando era o único apoio', () => {
    const one = [{ id: 1, d: 0, t: 3 }];
    const r1 = computeResult(g, doc({ lines: one, mode: 'needed' }));
    expect(r1.loose).toBe(0);
    // desliga todos os trechos pelo centro de cada um
    const overrides = [] as { x: number; y: number; on: boolean }[];
    const seen = new Set<number>();
    for (let i = 0; i < g.N; i++) if (r1.F[i] && r1.segKeep[r1.segLab[i]] && !seen.has(r1.segLab[i])) {
      seen.add(r1.segLab[i]);
      overrides.push({ x: ((i % g.W) + 0.5) / g.ppm, y: (Math.floor(i / g.W) + 0.5) / g.ppm, on: false });
    }
    const r2 = computeResult(g, doc({ lines: one, mode: 'needed', overrides }));
    expect(r2.loose).toBe(1);
  });

  it('filete livre automático no traço do O segura o miolo', () => {
    // ponto no anel, à esquerda do centro
    const cxPx = (100 - 0) / 300 * (g.lbox!.x1 - g.lbox!.x0);
    const gx = g.lbox!.x0 + cxPx - 55 * (g.lbox!.x1 - g.lbox!.x0) / 230;
    const gy = (g.lbox!.y0 + g.lbox!.y1) / 2;
    const b = autoBridgeAt(g, gx, gy, 2, 1);
    expect(b).not.toBeNull();
    const r = computeResult(g, doc({ lines: [], bridges: [b!] }));
    expect(r.loose).toBe(0);
  });

  it('lascas pequenas viram PVC', () => {
    // quadradinho de ~4 px na origem: passa pela limpeza da grade, mas é menor que 10 mm²
    const tiny = paint(300, 200, ring(100, 100, 40, 70), rect(250, 100, 254, 104));
    const g2 = buildGrid(tiny, gridOpts({ quality: 400 }));
    const without = computeResult(g2, doc({ lines: [], sliver: 0 }));
    const withS = computeResult(g2, doc({ lines: [], sliver: 10 }));
    expect(without.slivers).toBe(0);
    expect(withS.slivers).toBe(1);
    const cut = (r: { Pf: Uint8Array }) => r.Pf.reduce((a, v) => a + (v ? 0 : 1), 0);
    expect(cut(withS)).toBeLessThan(cut(without));
  });

  it('bolinhas não encostam no desenho', () => {
    const r = computeResult(g, doc({ lines, dots: { on: true, d: 1.3, p: 2.5, c: 1, e: 2, box: false, stagger: false } }));
    expect(r.dots.length).toBeGreaterThan(0);
    for (let k = 0; k < r.dots.length; k += 2) {
      const x = Math.round(r.dots[k] * g.ppm), y = Math.round(r.dots[k + 1] * g.ppm);
      expect(r.Pf[y * g.W + x]).toBe(1);
    }
    const box = computeResult(g, doc({ lines, dots: { on: true, d: 1.3, p: 2.5, c: 1, e: 2, box: true, stagger: false } }));
    expect(box.dots.length).toBeLessThan(r.dots.length);
  });
});

describe('trace e exportação', () => {
  it('quadrado vira um contorno com o perímetro certo', () => {
    const W = 40, H = 40;
    const Pf = new Uint8Array(W * H).fill(1);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) Pf[y * W + x] = 0;
    const t = trace(Pf, W, H, false);
    expect(t.loops).toHaveLength(1);
    expect(t.lenPx).toBeGreaterThan(76);
    expect(t.lenPx).toBeLessThan(82);
  });

  it('SVG em mm e G-code com contorno da placa por último', () => {
    const g = buildGrid(OI(), gridOpts());
    const d = doc({ lines: distribute(g, { angle: 0, distMode: 'count', bands: 3, spacing: 10, thick: 3, ensure: true }, idGen()) });
    const r = computeResult(g, d);
    const tr = trace(r.Pf, g.W, g.H, true);
    const input = { g, doc: d, trace: tr, dots: r.dots, name: 'teste' };
    const svg = buildSVG(input);
    expect(svg).toMatch(/width="\d+\.\d{3}mm"/);
    expect(svg).toContain('<rect id="placa"');
    const gc = buildGcode(input);
    const lines = gc.code.trim().split('\n');
    expect(lines[0]).toContain('Molde Lab');
    expect(gc.code).toContain('G21');
    expect(gc.code).toContain('M4 S0');
    expect(lines.slice(-3)).toEqual(['M5', 'G0 X0 Y0', 'M2']);
    // último corte antes do M5 fecha o contorno da placa: termina num canto da placa
    const lastCut = lines.slice(0, -3).reverse().find((l) => l.startsWith('G1'))!;
    const [, X, Y] = lastCut.match(/X([\d.]+) Y([\d.]+)/)!.map(Number);
    const Wmm = g.W / g.ppm, Hmm = g.H / g.ppm;
    expect([0, Wmm].some((v) => Math.abs(v - X) < 0.01)).toBe(true);
    expect([0, Hmm].some((v) => Math.abs(v - Y) < 0.01)).toBe(true);
    expect(gc.code).toContain('S1000 F300');
    expect(cutLengthMm(input)).toBeGreaterThan(0);
  });
});

describe('logo de exemplo (MOLDE LAB)', () => {
  const img = loadPng('tests/fixtures/molde-lab.png');
  const g = buildGrid(img, { logoMm: 296, marginX: 33, marginY: 5, quality: 1400, threshold: 128, invert: false });

  it('tem as peças soltas do O, do D, do A e as duas do B', () => {
    expect(g.islands).toBe(5);
    expect(g.W / g.ppm).toBeCloseTo(362, 0);
  });

  for (const [name, bands, thick] of [['estêncil', 3, 4.4], ['faixas', 5, 2.8], ['faixas finas', 8, 2.6]] as const) {
    it(`${name}: nada cai`, () => {
      const lines = distribute(g, { angle: 0, distMode: 'count', bands, spacing: 12, thick, ensure: true }, idGen());
      expect(lines.length).toBeGreaterThanOrEqual(bands - 1);
      const r = computeResult(g, doc({ lines }));
      expect(r.loose).toBe(0);
    });
  }
});

describe('traço fino', () => {
  // 300 px = 100 mm → 3 px/mm
  const opts = { logoMm: 100, marginX: 10, marginY: 10, quality: 300, threshold: 128, invert: false };

  it('acha filete de PVC estreito entre dois cortes e ignora o largo', () => {
    // dois blocos de corte separados por PVC de ~0,67 mm (2 px) e outros dois por 3 mm (9 px)
    const img = paint(300, 120, rect(10, 10, 60, 110), rect(62, 10, 120, 110), rect(160, 10, 200, 110), rect(209, 10, 290, 110));
    const g = buildGrid(img, opts);
    const r = computeResult(g, doc({ ...opts, lines: [] }));
    const t = thinSpots(g, r.Pf, 1, 0);
    expect(t.spots).toHaveLength(1);
    expect(t.spots[0].kind).toBe('pvc');
    expect(t.spots[0].width).toBeLessThan(1);
    expect(t.spots[0].h).toBeGreaterThan(25);
  });

  it('acha corte estreito', () => {
    const img = paint(300, 120, rect(10, 10, 290, 12), rect(10, 60, 290, 110));
    const g = buildGrid(img, opts);
    const r = computeResult(g, doc({ ...opts, lines: [] }));
    const t = thinSpots(g, r.Pf, 0, 1.5);
    expect(t.spots.map((s) => s.kind)).toEqual(['cut']);
  });

  it('fiapo de corte encostado no filete vira PVC', () => {
    // barra de corte cuja borda de baixo fica 1 px abaixo da linha de alça
    const img = paint(300, 120, rect(10, 10, 290, 61));
    const g = buildGrid(img, opts);
    const d = doc({ ...opts, angle: 0, lines: [{ id: 1, d: (g.lbox!.y1 - 1.5 - g.H / 2) / g.ppm - 1.5, t: 3 }], fiapo: 0 });
    const sem = computeResult(g, d);
    const com = computeResult(g, { ...d, fiapo: 0.8 });
    const cut = (p: Uint8Array) => p.reduce((n, v) => n + (v ? 0 : 1), 0);
    expect(cut(com.Pf)).toBeLessThan(cut(sem.Pf));
  });
});

describe('abertura rápida (disco pequeno)', () => {
  it('dá o mesmo resultado que a transformada de distância', () => {
    const W = 120, H = 80, R = new Uint8Array(W * H);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 40; k++) {
      const x0 = Math.floor(rnd() * W), y0 = Math.floor(rnd() * H), w = 1 + Math.floor(rnd() * 12), h = 1 + Math.floor(rnd() * 12);
      for (let y = y0; y < Math.min(H, y0 + h); y++) for (let x = x0; x < Math.min(W, x0 + w); x++) R[y * W + x] = 1;
    }
    for (const px of [1, 2.2, 4]) {
      const a = thinPart(R, W, H, px).thin, b = thinPart(R, W, H, px, true).thin;
      expect(Array.from(a)).toEqual(Array.from(b));
    }
  });
});

describe('filetes por letra', () => {
  it('O + I: segura o miolo do O sem linhas', () => {
    const g = buildGrid(OI(), gridOpts());
    const d = doc({ distMode: 'letter', perLetter: 2, thick: 2 });
    const bs = letterBridges(g, d, idGen());
    expect(bs.length).toBeGreaterThan(0);
    expect(bs.every((b) => b.auto)).toBe(true);
    expect(computeResult(g, { ...d, lines: [], bridges: bs }).loose).toBe(0);
  });

  it('logo de exemplo: nada cai, ~2 faixas por letra', () => {
    const g = buildGrid(loadPng('tests/fixtures/molde-lab.png'), doc());
    for (const k of [1, 2, 3]) {
      const d = doc({ distMode: 'letter', perLetter: k, thick: 3 });
      const bs = letterBridges(g, d, idGen());
      expect(computeResult(g, { ...d, lines: [], bridges: bs }).loose).toBe(0);
      // 8 letras; cada faixa vira 1 a 3 filetes (um por traço)
      expect(bs.length).toBeGreaterThanOrEqual(8 * k);
    }
  });

  it('distribute não cria linhas no modo por letra', () => {
    const g = buildGrid(OI(), gridOpts());
    expect(distribute(g, doc({ distMode: 'letter' }), idGen())).toEqual([]);
  });
});

describe('limiar automático', () => {
  it('fundo cinza claro e logo cinza escuro', () => {
    const img = paint(200, 100, rect(50, 30, 150, 70));
    for (let i = 0; i < img.data.length; i++) img.data[i] = img.data[i] ? 225 : 70;
    const a = autoThreshold(img);
    expect(a.threshold).toBeGreaterThan(70);
    expect(a.threshold).toBeLessThanOrEqual(225);
    expect(a.invert).toBe(false);
    const g = buildGrid(img, { logoMm: 100, marginX: 5, marginY: 5, quality: 200, threshold: a.threshold, invert: a.invert });
    expect(g.lbox!.x1 - g.lbox!.x0).toBeGreaterThan(150);
  });

  it('logo claro em fundo escuro pede inverter', () => {
    const img = paint(200, 100, rect(50, 30, 150, 70));
    for (let i = 0; i < img.data.length; i++) img.data[i] = 255 - img.data[i];
    expect(autoThreshold(img).invert).toBe(true);
  });
});

describe('recorte de parte do arquivo', () => {
  it('imagem: só o O (metade esquerda) tem miolo; o I sozinho não', () => {
    const img = OI();
    expect(buildGrid(img, gridOpts()).islands).toBe(1);
    expect(buildGrid(img, gridOpts({ crop: { x0: 0, y0: 0, x1: 0.55, y1: 1 } })).islands).toBe(1);
    expect(buildGrid(img, gridOpts({ crop: { x0: 0.6, y0: 0, x1: 1, y1: 1 } })).islands).toBe(0);
  });

  it('recorte inválido é ignorado', () => {
    const g0 = buildGrid(OI(), gridOpts()), g1 = buildGrid(OI(), gridOpts({ crop: { x0: 0.5, y0: 0, x1: 0.5, y1: 1 } }));
    expect(g1.W).toBe(g0.W);
  });
});
