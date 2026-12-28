// Gera o logo "MOLDE LAB" (o nome do projeto) usado como exemplo no app e nos testes.
// As letras são desenhadas aqui, sem fonte nem marca de terceiros.
// Uso: node scripts/logo-exemplo.mjs
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { createServer } from 'vite';

const H = 34.9; // altura das letras
const S = 7; // espessura do traço
const GAP = 5;
const SPACE = 22;
const WIDTH = 296;

/** Retângulo com raio por canto: [sup. esq., sup. dir., inf. dir., inf. esq.]. */
function box(x0, y0, x1, y1, [a, b, c, d]) {
  const pts = [];
  const corner = (cx, cy, r, from) => {
    if (!r) { pts.push([cx, cy]); return; }
    for (let i = 0; i <= 12; i++) {
      const t = ((from + (90 * i) / 12) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  };
  corner(x0 + a, y0 + a, a, 180);
  corner(x1 - b, y0 + b, b, 270);
  corner(x1 - c, y1 - c, c, 0);
  corner(x0 + d, y1 - d, d, 90);
  return pts;
}
const hole = (pts) => [...pts].reverse(); // sentido contrário: furo na regra "nonzero"

const M = (H - S) / 2; // topo da barra do meio
const A = 34; // largura do A
const leg = (y) => (A / 2 - 5) * (1 - y / H); // borda externa da perna esquerda do A
const LETTERS = {
  M: { w: 40, rings: [[[0, 0], [9, 0], [20, 21], [31, 0], [40, 0], [40, H], [33, H], [33, 12], [22.5, 32], [17.5, 32], [7, 12], [7, H], [0, H]]] },
  O: { w: 32, rings: [box(0, 0, 32, H, [11, 11, 11, 11]), hole(box(S, S, 32 - S, H - S, [5, 5, 5, 5]))] },
  L: { w: 24, rings: [[[0, 0], [S, 0], [S, H - S], [24, H - S], [24, H], [0, H]]] },
  D: { w: 32, rings: [box(0, 0, 32, H, [0, 12, 12, 0]), hole(box(S, S, 32 - S, H - S, [0, 6, 6, 0]))] },
  E: { w: 26, rings: [[[0, 0], [26, 0], [26, S], [S, S], [S, M], [23, M], [23, M + S], [S, M + S], [S, H - S], [26, H - S], [26, H], [0, H]]] },
  A: {
    w: A,
    rings: [
      [[A / 2 - 5, 0], [A / 2 + 5, 0], [A, H], [A - 8, H], [A - leg(28) - 8, 28], [leg(28) + 8, 28], [8, H], [0, H]],
      hole([[A / 2, H * (1 - (A / 2 - 8) / (A / 2 - 5))], [A - leg(21) - 8, 21], [leg(21) + 8, 21]]),
    ],
  },
  B: {
    w: 32,
    rings: [
      [...box(0, 0, 30, H / 2, [0, 7, 0, 0]).slice(0, -2), [30, 14], [27, H / 2], [32, H - 14], ...box(0, H / 2, 32, H, [0, 0, 8, 0]).slice(2)],
      hole(box(S, S, 30 - S, M, [0, 3, 3, 0])),
      hole(box(S, M + S, 32 - S, H - S, [0, 3, 3, 0])),
    ],
  },
};

const fills = [];
let x = 0;
for (const ch of 'MOLDE LAB') {
  if (ch === ' ') { x += SPACE - GAP; continue; }
  const { w, rings } = LETTERS[ch];
  fills.push({ rings: rings.map((r) => r.map(([px, py]) => [px + x, py])), evenOdd: false, lum: 0 });
  x += w + GAP;
}
const k = WIDTH / (x - GAP);
const r3 = (n) => Math.round(n * 1000) / 1000;
for (const f of fills) f.rings = f.rings.map((r) => r.map(([px, py]) => ({ x: r3(px * k), y: r3(py) })));
writeFileSync('src/examples/molde-lab.vec.json', JSON.stringify({ fills, stats: { fills: fills.length, strokes: 0, text: 0, images: 0 } }) + '\n');

// a mesma marca em imagem, com o rasterizador do próprio núcleo
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { rasterize } = await vite.ssrLoadModule('/src/core/vector.ts');
const PX = 8, PAD = 16;
const W = WIDTH * PX + 2 * PAD, h = Math.round(H * PX) + 2 * PAD;
const gray = rasterize(fills.flatMap((f) => f.rings.map((r) => r.map((p) => ({ x: p.x * PX + PAD, y: p.y * PX + PAD })))), W, h);
const png = new PNG({ width: W, height: h });
for (let i = 0; i < gray.length; i++) png.data.set([gray[i], gray[i], gray[i], 255], i * 4);
writeFileSync('tests/fixtures/molde-lab.png', PNG.sync.write(png, { colorType: 0 }));
await vite.close();
console.log(`${fills.length} letras, ${WIDTH} × ${H} mm`);
