import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { expect, filetePoint, settle, state, strokePoint, test, tinyPdf, toPage, waitReady } from './helpers';

test.describe('abertura', () => {
  test('logo de teste com estilo Estêncil e nada caindo', async ({ app }) => {
    await expect(app.locator('#srcKind')).toHaveText('vetor');
    await expect(app.locator('#status')).toContainText('nada cai');
    await expect(app.locator('#status')).toContainText('362,0 × 45,0 mm');
    await expect(app.locator('.preset[data-preset="estencil"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.locator('#banner')).toBeVisible();
    const s = await state(app);
    expect(s.loose).toBe(0);
    expect(s.filetes).toBeGreaterThan(20);
    // o canvas desenhou alguma coisa
    const painted = await app.evaluate(() => {
      const c = document.getElementById('cv') as HTMLCanvasElement;
      return c.width > 0 && c.height > 0;
    });
    expect(painted).toBe(true);
  });

  test('banner fecha com "Entendi"', async ({ app }) => {
    await app.click('#bannerClose');
    await expect(app.locator('#banner')).toBeHidden();
  });
});

test.describe('ferramentas e atalhos', () => {
  test('botões da barra trocam a ferramenta', async ({ app }) => {
    for (const t of ['line', 'bridge', 'toggle', 'pan', 'select']) {
      await app.click(`.tb[data-tool="${t}"]`);
      await expect(app.locator(`.tb[data-tool="${t}"]`)).toHaveAttribute('aria-pressed', 'true');
      expect((await state(app)).tool).toBe(t);
    }
  });

  test('teclas V L B F H', async ({ app }) => {
    const keys: Record<string, string> = { l: 'line', b: 'bridge', f: 'toggle', h: 'pan', v: 'select' };
    for (const [k, t] of Object.entries(keys)) {
      await app.keyboard.press(k);
      expect((await state(app)).tool).toBe(t);
    }
  });

  test('zoom: botões e tecla 0', async ({ app }) => {
    await app.setViewportSize({ width: 1920, height: 900 }); // botões +/− só aparecem em tela larga
    const pct = app.locator('#zoomPct');
    // espera a mesa se reajustar à janela nova antes de guardar o zoom de referência
    await app.waitForFunction(() => window.cortaView.cw === document.getElementById('work')!.getBoundingClientRect().width);
    await settle(app);
    const p0 = (await pct.textContent())!;
    await app.click('#zoomIn');
    await expect(pct).not.toHaveText(p0);
    await app.click('#zoomOut');
    await app.click('#zoomOut');
    await app.keyboard.press('0');
    await expect(pct).toHaveText(p0);
  });

  test('roda do mouse aproxima', async ({ app }) => {
    const s0 = await app.evaluate(() => window.cortaView.scale);
    const box = (await app.locator('#cv').boundingBox())!;
    await app.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await app.mouse.wheel(0, -400);
    expect(await app.evaluate(() => window.cortaView.scale)).toBeGreaterThan(s0);
  });
});

test.describe('estilos e painel', () => {
  test('trocar estilo, desfazer e refazer', async ({ app }) => {
    await app.click('.preset[data-preset="faixas"]');
    await settle(app);
    await expect(app.locator('.preset[data-preset="faixas"]')).toHaveAttribute('aria-pressed', 'true');
    expect((await state(app)).lines).toBe(4);
    expect((await state(app)).loose).toBe(0);
    await app.click('#undoBtn');
    await settle(app);
    await expect(app.locator('.preset[data-preset="estencil"]')).toHaveAttribute('aria-pressed', 'true');
    expect((await state(app)).lines).toBe(2);
    await app.keyboard.press('Control+y');
    await settle(app);
    expect((await state(app)).lines).toBe(4);
  });

  test('faixas e espessura pelos sliders', async ({ app }) => {
    await app.locator('#bands').fill('6');
    await settle(app);
    await expect(app.locator('#bandsOut')).toHaveText('6');
    expect((await state(app)).lines).toBe(5);
    await app.locator('#thick').fill('3');
    await settle(app);
    await expect(app.locator('#thickOut')).toContainText('3');
    const t = await app.evaluate(() => window.corta.doc.lines.map((l: { t: number }) => l.t));
    expect(t.every((x: number) => x === 3)).toBe(true);
  });

  test('"Só onde precisa" deixa menos filetes', async ({ app }) => {
    const full = (await state(app)).filetes;
    await app.locator('label:has(#modeNeed)').click();
    await settle(app);
    const s = await state(app);
    expect(s.filetes).toBeLessThan(full);
    expect(s.loose).toBe(0);
  });

  test('direção vertical e inclinada', async ({ app }) => {
    await app.locator('label:has(#dirV)').click();
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.angle)).toBe(90);
    await app.locator('label:has(#dirA)').click();
    await expect(app.locator('#angleField')).toBeVisible();
    await app.locator('#angle').fill('20');
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.angle)).toBe(20);
    expect((await state(app)).loose).toBe(0);
  });

  test('fundo de bolinhas', async ({ app }) => {
    await app.check('#dotsOn');
    await expect(app.locator('#dotsFields')).toBeVisible();
    await settle(app);
    await expect(app.locator('#status')).toContainText('bolinhas');
    await app.locator('label:has(#dotBox)').click();
    await settle(app);
    await expect(app.locator('#status')).toContainText('bolinhas');
  });

  test('seções recolhidas abrem e mudam a placa', async ({ app }) => {
    const sec = app.locator('details.fold', { hasText: 'Logo e placa' });
    await expect(sec.locator('#logoMm')).toBeHidden();
    await sec.locator('summary').click();
    await expect(sec.locator('#logoMm')).toBeVisible();
    await sec.locator('#logoMm').fill('150');
    await sec.locator('#logoMm').press('Enter');
    await settle(app);
    await expect(app.locator('#plateDims')).toContainText('216,0');
  });

  test('redistribuir, nova linha e limpar linhas', async ({ app }) => {
    await app.click('#addLine');
    await settle(app);
    expect((await state(app)).lines).toBe(3);
    await app.click('#redistribute');
    await settle(app);
    expect((await state(app)).lines).toBe(2);
    await app.click('#clearLines');
    await settle(app);
    const s = await state(app);
    expect(s.lines).toBe(0);
    expect(s.loose).toBeGreaterThan(0);
    await expect(app.locator('#status .pill.bad')).toBeVisible();
  });

  test('trocar logo de teste', async ({ app }) => {
    const sec = app.locator('details.fold', { hasText: 'Logo e placa' });
    await sec.locator('summary').click();
    await app.selectOption('#testLogo', 'padaria');
    await settle(app);
    await expect(app.locator('#fileName')).toContainText(/padaria/i);
    expect((await state(app)).loose).toBe(0);
  });
});

test.describe('edição na mesa', () => {
  test('arrastar uma linha, setas, apagar e desfazer', async ({ app }) => {
    const l0 = await app.evaluate(() => {
      const S = window.corta, g = S.g, l = S.doc.lines[0];
      return { id: l.id, d: l.d, gy: g.H / 2 + l.d * g.ppm, gx: g.W * 0.05 };
    });
    const p = await toPage(app, l0.gx, l0.gy);
    await app.mouse.move(p.x, p.y);
    await app.mouse.down();
    await app.mouse.move(p.x, p.y + 10, { steps: 4 });
    await app.mouse.move(p.x, p.y + 25, { steps: 4 });
    await app.mouse.up();
    await settle(app);
    const d1 = await app.evaluate((id) => window.corta.doc.lines.find((l: { id: number }) => l.id === id).d, l0.id);
    expect(d1).toBeGreaterThan(l0.d);
    await expect(app.locator('#selSec')).toBeVisible();

    await app.keyboard.press('ArrowUp');
    const d2 = await app.evaluate((id) => window.corta.doc.lines.find((l: { id: number }) => l.id === id).d, l0.id);
    expect(d2).toBeCloseTo(d1 - 0.5, 5);

    await app.keyboard.press('Delete');
    await settle(app);
    expect((await state(app)).lines).toBe(1);
    await app.keyboard.press('Control+z');
    await settle(app);
    expect((await state(app)).lines).toBe(2);
  });

  test('editar linha pelo painel e duplicar', async ({ app }) => {
    const l0 = await app.evaluate(() => {
      const S = window.corta, g = S.g, l = S.doc.lines[0];
      return { gy: g.H / 2 + l.d * g.ppm, gx: g.W * 0.05 };
    });
    const p = await toPage(app, l0.gx, l0.gy);
    await app.mouse.click(p.x, p.y);
    await expect(app.locator('#selSec')).toBeVisible();
    await app.locator('#selThick').fill('2');
    await app.locator('#selThick').press('Enter');
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.lines[0].t)).toBe(2);
    await app.click('#selDup');
    await settle(app);
    expect((await state(app)).lines).toBe(3);
  });

  test('ferramenta Linha cria linha onde clica', async ({ app }) => {
    await app.keyboard.press('l');
    const g = await app.evaluate(() => ({ W: window.corta.g.W, H: window.corta.g.H }));
    const p = await toPage(app, g.W * 0.5, g.H * 0.5);
    await app.mouse.click(p.x, p.y);
    await settle(app);
    expect((await state(app)).lines).toBe(3);
  });

  test('Filete livre: clique num traço põe filete', async ({ app }) => {
    await app.keyboard.press('b');
    const sp = await strokePoint(app);
    const p = await toPage(app, sp.gx, sp.gy);
    await app.mouse.click(p.x, p.y);
    await settle(app);
    const s = await state(app);
    expect(s.bridges).toBe(1);
    expect(s.sel?.kind).toBe('bridge');
    await expect(app.locator('#brSec')).toBeVisible();
    // o filete atravessa o traço inteiro e cola no PVC dos dois lados
    const len = Number((await app.locator('#brLen').inputValue()).replace(',', '.'));
    expect(len).toBeGreaterThan(2);
  });

  test('Filete livre: arrastar desenha, painel edita, apagar', async ({ app }) => {
    await app.keyboard.press('b');
    const g = await app.evaluate(() => ({ W: window.corta.g.W, H: window.corta.g.H }));
    const a = await toPage(app, g.W * 0.3, g.H * 0.2);
    const b = await toPage(app, g.W * 0.3, g.H * 0.8);
    await app.mouse.move(a.x, a.y);
    await app.mouse.down();
    await app.mouse.move(b.x, b.y, { steps: 6 });
    await app.mouse.up();
    await settle(app);
    expect((await state(app)).bridges).toBe(1);

    await app.locator('#brLen').fill('20');
    await app.locator('#brLen').press('Enter');
    await app.locator('#brAng').fill('45');
    await app.locator('#brAng').press('Enter');
    await settle(app);
    const br = await app.evaluate(() => window.corta.doc.bridges[0]);
    expect(Math.hypot(br.x2 - br.x1, br.y2 - br.y1)).toBeCloseTo(20, 0);

    await app.click('#brDup');
    await settle(app);
    expect((await state(app)).bridges).toBe(2);
    await app.click('#brDel');
    await settle(app);
    expect((await state(app)).bridges).toBe(1);
  });

  test('Filete livre: mover arrastando com a ferramenta Mover', async ({ app }) => {
    await app.keyboard.press('b');
    const sp = await strokePoint(app);
    const p = await toPage(app, sp.gx, sp.gy);
    await app.mouse.click(p.x, p.y);
    await settle(app);
    const b0 = await app.evaluate(() => ({ ...window.corta.doc.bridges[0] }));
    await app.keyboard.press('v');
    await app.mouse.move(p.x, p.y);
    await app.mouse.down();
    await app.mouse.move(p.x + 30, p.y, { steps: 6 });
    await app.mouse.up();
    await settle(app);
    const b1 = await app.evaluate(() => window.corta.doc.bridges[0]);
    expect(b1.x1).toBeGreaterThan(b0.x1);
  });

  test('Liga/desliga tira um filete e devolve', async ({ app }) => {
    const f0 = (await state(app)).filetes;
    await app.keyboard.press('f');
    const fp = await filetePoint(app);
    const p = await toPage(app, fp.gx, fp.gy);
    await app.mouse.click(p.x, p.y);
    await settle(app);
    let s = await state(app);
    expect(s.overrides).toBe(1);
    expect(s.filetes).toBe(f0 - 1);
    await expect(app.locator('#editsInfo')).toContainText('Ajustes à mão');
    await app.mouse.click(p.x, p.y);
    await settle(app);
    s = await state(app);
    expect(s.filetes).toBe(f0);
    await app.click('#clearManual');
    await settle(app);
    expect((await state(app)).overrides).toBe(0);
  });

  test('vistas da mesa e legenda', async ({ app }) => {
    for (const v of ['cut', 'silicone', 'original', 'edit']) {
      await app.click(`.views button[data-view="${v}"]`);
      expect((await state(app)).view).toBe(v);
      if (v === 'edit') await expect(app.locator('.legend')).toBeVisible();
      else await expect(app.locator('.legend')).toBeHidden();
    }
  });
});

test.describe('exportar', () => {
  test('SVG baixa com tamanho em mm', async ({ app }) => {
    await app.click('#exportBtn');
    await expect(app.locator('#exportModal')).toBeVisible();
    await expect(app.locator('#exInfo')).toContainText('362,0 × 45,0 mm');
    const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#exSave')]);
    expect(dl.suggestedFilename()).toMatch(/_corte\.svg$/);
    const svg = readFileSync((await dl.path())!, 'utf8');
    expect(svg).toContain('<svg');
    const w = Number(svg.match(/width="([\d.]+)mm"/)?.[1]);
    expect(w).toBeCloseTo(362, 0);
    expect(svg).toContain('id="placa"');
    await expect(app.locator('#exportModal')).toBeHidden();
  });

  test('G-code baixa .nc e começa/termina certo', async ({ app }) => {
    await app.click('#exportBtn');
    await app.locator('label:has(#exGcode)').click();
    await expect(app.locator('#exSave')).toHaveText(/G-code/);
    const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#exSave')]);
    expect(dl.suggestedFilename()).toMatch(/_grbl\.nc$/);
    const g = readFileSync((await dl.path())!, 'utf8');
    const cmds = g.split('\n').filter((l) => l && !l.startsWith(';'));
    expect(cmds.slice(0, 2)).toEqual(['G21', 'G90']);
    expect(cmds.findIndex((l) => l.startsWith('G1'))).toBeGreaterThan(cmds.indexOf('M4 S0'));
    expect(g.trim().endsWith('M2')).toBe(true);
  });

  test('copiar código e fechar com Esc', async ({ app, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await app.click('#exportBtn');
    await app.click('#exCopy');
    await expect(app.locator('#toast')).toContainText('Copiado');
    const clip = await app.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain('<svg');
    await app.keyboard.press('Escape');
    await expect(app.locator('#exportModal')).toBeHidden();
  });

  test('aviso quando alguma peça vai cair', async ({ app }) => {
    await app.click('#clearLines');
    await settle(app);
    await app.click('#exportBtn');
    await expect(app.locator('#exWarn')).toBeVisible();
    await expect(app.locator('#exWarn')).toContainText('cair');
  });
});

test.describe('abrir arquivos', () => {
  test('PNG', async ({ app }) => {
    await app.setInputFiles('#fileInput', 'tests/fixtures/molde-lab.png');
    await settle(app);
    await expect(app.locator('#fileName')).toHaveText('molde-lab.png');
    await expect(app.locator('#banner')).toBeHidden();
    expect((await state(app)).loose).toBe(0);
  });

  test('SVG com fundo transparente', async ({ app }) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect x="20" y="20" width="360" height="120" fill="#000"/><rect x="80" y="60" width="240" height="40" fill="#fff"/></svg>';
    await app.setInputFiles('#fileInput', { name: 'quadro.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await settle(app);
    await expect(app.locator('#fileName')).toHaveText('quadro.svg');
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(1);
    expect((await state(app)).loose).toBe(0);
  });

  test('SVG só com viewBox (sem width/height)', async ({ app }) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 160"><rect x="20" y="20" width="360" height="120"/><rect x="80" y="60" width="240" height="40" fill="#fff"/></svg>';
    await app.setInputFiles('#fileInput', { name: 'viewbox.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await settle(app);
    await expect(app.locator('#fileName')).toHaveText('viewbox.svg');
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(1);
  });

  test('PDF vetorial abre como vetor e exporta as curvas', async ({ app }) => {
    await app.setInputFiles('#fileInput', { name: 'logo.pdf', mimeType: 'application/pdf', buffer: tinyPdf() });
    await expect(app.locator('#fileName')).toHaveText('logo.pdf', { timeout: 15_000 });
    await expect(app.locator('#srcKind')).toHaveText('vetor');
    await settle(app);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(1);
    expect(await app.evaluate(() => !!window.corta.g.vec)).toBe(true);
    expect((await state(app)).loose).toBe(0);
    // retângulo com furo: corte vetorial = cantos retos, poucos pontos por contorno
    const pts = await app.evaluate(() => window.corta.tr.loops.map((l: number[]) => l.length / 2));
    expect(Math.max(...pts)).toBeLessThan(40);
  });

  test('PDF com texto cai para imagem e avisa', async ({ app }) => {
    await app.setInputFiles('#fileInput', { name: 'texto.pdf', mimeType: 'application/pdf', buffer: tinyPdf(true) });
    await expect(app.locator('#fileName')).toHaveText('texto.pdf', { timeout: 15_000 });
    await expect(app.locator('#srcKind')).toHaveText('imagem');
    await expect(app.locator('#toast')).toContainText('texto');
  });

  // arquivos reais ficam em refs/ (fora do git): todo PDF que estiver lá precisa abrir sem peça caindo
  const refs = existsSync('refs') ? readdirSync('refs').filter((f) => /\.pdf$/i.test(f)) : [];
  refs.forEach((file, i) => {
    test(`PDF real de refs/ nº ${i + 1}`, async ({ app }) => {
      await app.setInputFiles('#fileInput', `refs/${file}`);
      await expect(app.locator('#fileName')).toHaveText(file, { timeout: 20_000 });
      await settle(app);
      expect((await state(app)).loose).toBe(0);
    });
  });

  test('arquivo do Corel mostra aviso', async ({ app }) => {
    await app.setInputFiles('#fileInput', { name: 'logo.cdr', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
    await expect(app.locator('#toast')).toContainText('Corel');
  });
});

test.describe('tema', () => {
  test('botão troca claro/escuro e a escolha fica salva', async ({ app }) => {
    const bg = () => app.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const t0 = await app.evaluate(() => document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
    const bg0 = await bg();
    await app.click('#themeBtn');
    const t1 = await app.evaluate(() => document.documentElement.dataset.theme);
    expect(t1).toBe(t0 === 'dark' ? 'light' : 'dark');
    expect(await bg()).not.toBe(bg0);
    await app.reload();
    await waitReady(app);
    expect(await app.evaluate(() => document.documentElement.dataset.theme)).toBe(t1);
  });

  test('mesa do canvas acompanha o tema', async ({ app }) => {
    const desk = () => app.evaluate(() => {
      const c = document.getElementById('cv') as HTMLCanvasElement;
      const d = c.getContext('2d')!.getImageData(3, Math.floor(c.height / 2), 1, 1).data;
      return d[0] + d[1] + d[2];
    });
    const a = await desk();
    await app.click('#themeBtn');
    await app.waitForTimeout(100);
    const b = await desk();
    expect(Math.abs(a - b)).toBeGreaterThan(100);
  });
});
