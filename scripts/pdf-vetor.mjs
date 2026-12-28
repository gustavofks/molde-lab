// Extrai os preenchimentos vetoriais da página 1 de um PDF (mesmo caminho do app) e grava em JSON.
// Uso: node scripts/pdf-vetor.mjs entrada.pdf saida.json
import { readFileSync, writeFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createServer } from 'vite';

const [, , inp, out] = process.argv;
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { pdfOpsToVector } = await vite.ssrLoadModule('/src/core/vector.ts');
const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(inp)), isEvalSupported: false }).promise;
const page = await pdf.getPage(1);
const ops = await page.getOperatorList();
const vp = page.getViewport({ scale: 1 });
const v = pdfOpsToVector(ops.fnArray, ops.argsArray, pdfjs.OPS, vp.transform);
const r3 = (n) => Math.round(n * 1000) / 1000;
v.fills = v.fills.map((f) => ({ ...f, lum: Math.round(f.lum), rings: f.rings.map((p) => p.map((q) => ({ x: r3(q.x), y: r3(q.y) }))) }));
writeFileSync(out, JSON.stringify(v));
console.log(`${v.fills.length} preenchimentos, ${v.fills.reduce((n, f) => n + f.rings.reduce((m, p) => m + p.length, 0), 0)} pontos`, v.stats);
await vite.close();
