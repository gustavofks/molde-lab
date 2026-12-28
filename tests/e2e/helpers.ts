import { test as base, expect, type Page } from '@playwright/test';

/* Acesso ao estado do app (o main.ts expõe `window.corta` = S e `window.cortaView` = V). */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { corta: any; cortaView: any }
}

/** Página aberta com o logo de teste pronto; falha o teste se a página der erro no console. */
export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => {
      // fontes do Google podem falhar sem internet; não é erro do app
      if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text() + (m.location().url ?? ''))) errors.push('console: ' + m.text());
    });
    await page.goto('/');
    await waitReady(page);
    await use(page);
    expect(errors, 'erros no console').toEqual([]);
  },
});
export { expect };

/** Espera o cálculo e o contorno (que roda 300 ms depois) terminarem. */
export async function waitReady(page: Page) {
  await page.waitForFunction(() => !!(window.corta?.res && window.corta?.tr && window.cortaView?.scale));
  await page.waitForTimeout(80);
}

/** Espera recalcular depois de uma mudança (o contorno é refeito por último). */
export async function settle(page: Page) {
  await page.waitForTimeout(450);
  await waitReady(page);
}

/** Pixel da grade → coordenada da página. */
export function toPage(page: Page, gx: number, gy: number) {
  return page.evaluate(([gx, gy]) => {
    const V = window.cortaView, r = document.getElementById('cv')!.getBoundingClientRect();
    return { x: r.left + V.ox + gx * V.scale, y: r.top + V.oy + gy * V.scale };
  }, [gx, gy] as const);
}

/** Centro de um traço do desenho (corte) na linha do meio da placa. */
export function strokePoint(page: Page) {
  return page.evaluate(() => {
    const g = window.corta.g, r = window.corta.res;
    const y = Math.floor(g.H / 2), min = 2 * g.ppm;
    let x = 0;
    while (x < g.W) {
      if (r.Pf[y * g.W + x] === 0) {
        let e = x;
        while (e < g.W && r.Pf[y * g.W + e] === 0) e++;
        if (e - x >= min) return { gx: (x + e) / 2, gy: y };
        x = e;
      } else x++;
    }
    throw new Error('nenhum traço na linha do meio');
  });
}

/** Ponto no meio de um filete de linha (PVC que era corte). */
export function filetePoint(page: Page) {
  return page.evaluate(() => {
    const g = window.corta.g, r = window.corta.res;
    for (let y = 0; y < g.H; y++) {
      for (let x = Math.floor(g.W * 0.2); x < g.W; x++) {
        const i = y * g.W + x;
        if (r.F[i] && r.segKeep[r.segLab[i]]) {
          // desce até o meio do filete
          let y2 = y;
          while (y2 < g.H && r.F[y2 * g.W + x]) y2++;
          return { gx: x + 1, gy: (y + y2) / 2 };
        }
      }
    }
    throw new Error('nenhum filete');
  });
}

export const state = (page: Page) => page.evaluate(() => {
  const S = window.corta;
  return {
    lines: S.doc.lines.length, bridges: S.doc.bridges.length, overrides: S.doc.overrides.length,
    loose: S.res.loose, filetes: S.res.nFiletes, tool: S.tool, view: S.view, sel: S.sel,
  };
});

/** PDF com várias páginas; cada página é um conteúdo (operadores) numa página de 300 × 120 pt. */
export function multiPdf(pages: string[]): Buffer {
  const n = pages.length;
  const objs: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`];
  pages.forEach((c, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 120] /Contents ${4 + 2 * i} 0 R >>`);
    objs.push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** PDF mínimo de 1 página: retângulo preto com um furo branco (o miolo vira peça solta). */
export function tinyPdf(withText = false): Buffer {
  const content = '0 0 0 rg 20 20 260 80 re f 1 1 1 rg 60 45 180 30 re f' + (withText ? ' BT /F1 12 Tf 0 0 0 rg 25 5 Td (Oi) Tj ET' : '');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 120] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
