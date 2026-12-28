import { expect, settle, state, strokePoint, test, toPage } from './helpers';

test.describe('campos com valor ruim', () => {
  test('campo apagado volta ao valor anterior (não vira o mínimo)', async ({ app }) => {
    const sec = app.locator('details.fold', { hasText: 'Logo e placa' });
    await sec.locator('summary').click();
    await sec.locator('#logoMm').fill('');
    await sec.locator('#logoMm').press('Enter');
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.logoMm)).toBe(296);
    await expect(sec.locator('#logoMm')).toHaveValue('296');
  });

  test('valores fora do limite são presos no limite', async ({ app }) => {
    const sec = app.locator('details.fold', { hasText: 'Máquina GRBL' });
    await sec.locator('summary').click();
    await sec.locator('#gPower').fill('250');
    await sec.locator('#gPower').press('Enter');
    expect(await app.evaluate(() => window.corta.doc.machine.power)).toBe(100);
  });

  test('espessura de linha apagada não quebra', async ({ app }) => {
    const l = await app.evaluate(() => { const S = window.corta, g = S.g, l = S.doc.lines[0]; return { gy: g.H / 2 + l.d * g.ppm, gx: g.W * 0.05, t: l.t }; });
    const p = await toPage(app, l.gx, l.gy);
    await app.mouse.click(p.x, p.y);
    await app.locator('#selThick').fill('');
    await app.locator('#selThick').press('Enter');
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.lines[0].t)).toBe(l.t);
  });
});

test.describe('mesa', () => {
  test('esticar filete livre pela ponta (com Shift trava 15°)', async ({ app }) => {
    await app.keyboard.press('b');
    const sp = await strokePoint(app);
    const p = await toPage(app, sp.gx, sp.gy);
    await app.mouse.click(p.x, p.y);
    await settle(app);
    await app.keyboard.press('v');
    const b0 = await app.evaluate(() => ({ ...window.corta.doc.bridges[0] }));
    const ppm = await app.evaluate(() => window.corta.g.ppm);
    const e2 = await toPage(app, b0.x2 * ppm, b0.y2 * ppm);
    await app.mouse.move(e2.x, e2.y);
    await app.mouse.down();
    await app.keyboard.down('Shift');
    await app.mouse.move(e2.x + 40, e2.y + 60, { steps: 6 });
    await app.mouse.up();
    await app.keyboard.up('Shift');
    await settle(app);
    const b1 = await app.evaluate(() => window.corta.doc.bridges[0]);
    expect(b1.x1).toBeCloseTo(b0.x1, 5);
    const ang = (Math.atan2(b1.y2 - b1.y1, b1.x2 - b1.x1) * 180) / Math.PI;
    expect(Math.abs(ang / 15 - Math.round(ang / 15))).toBeLessThan(0.02);
    expect(Math.hypot(b1.x2 - b1.x1, b1.y2 - b1.y1)).toBeGreaterThan(Math.hypot(b0.x2 - b0.x1, b0.y2 - b0.y1));
  });

  test('clique no vazio tira a seleção; Esc também', async ({ app }) => {
    const l = await app.evaluate(() => { const S = window.corta, g = S.g, l = S.doc.lines[0]; return { gy: g.H / 2 + l.d * g.ppm, gx: g.W * 0.05 }; });
    const p = await toPage(app, l.gx, l.gy);
    await app.mouse.click(p.x, p.y);
    expect((await state(app)).sel).not.toBeNull();
    const box = (await app.locator('#cv').boundingBox())!;
    await app.mouse.click(box.x + box.width / 2, box.y + box.height - 80);
    expect((await state(app)).sel).toBeNull();
    await app.mouse.click(p.x, p.y);
    await app.keyboard.press('Escape');
    expect((await state(app)).sel).toBeNull();
  });

  test('arrastar o fundo move a vista; Espaço vira mão', async ({ app }) => {
    const box = (await app.locator('#cv').boundingBox())!;
    const ox0 = await app.evaluate(() => window.cortaView.ox);
    await app.mouse.move(box.x + box.width / 2, box.y + box.height - 90);
    await app.mouse.down();
    await app.mouse.move(box.x + box.width / 2 + 60, box.y + box.height - 90, { steps: 5 });
    await app.mouse.up();
    expect(await app.evaluate(() => window.cortaView.ox)).toBeCloseTo(ox0 + 60, 0);
  });

  test('pinça com dois dedos aproxima (toque real via CDP)', async ({ app }) => {
    const s0 = await app.evaluate(() => window.cortaView.scale);
    const box = (await app.locator('#cv').boundingBox())!;
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const cdp = await app.context().newCDPSession(app);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', d: number) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }],
    });
    await touch('touchStart', 40);
    for (const d of [50, 60, 70, 80]) await touch('touchMove', d);
    await touch('touchEnd', 0);
    expect(await app.evaluate(() => window.cortaView.scale)).toBeCloseTo(s0 * 2, 1);
  });
});

test.describe('abrir por arrastar e colar', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect x="20" y="20" width="360" height="120"/><rect x="80" y="60" width="240" height="40" fill="#fff"/></svg>';

  test('soltar arquivo na mesa', async ({ app }) => {
    const dt = await app.evaluateHandle((s) => {
      const d = new DataTransfer();
      d.items.add(new File([s], 'solto.svg', { type: 'image/svg+xml' }));
      return d;
    }, svg);
    await app.dispatchEvent('#work', 'dragenter', { dataTransfer: dt });
    await expect(app.locator('#drop')).toBeVisible();
    await app.dispatchEvent('#work', 'drop', { dataTransfer: dt });
    await expect(app.locator('#drop')).toBeHidden();
    await expect(app.locator('#fileName')).toHaveText('solto.svg');
  });

  test('colar imagem', async ({ app }) => {
    await app.evaluate((s) => {
      const d = new DataTransfer();
      d.items.add(new File([s], 'colado.svg', { type: 'image/svg+xml' }));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d }));
    }, svg);
    await expect(app.locator('#fileName')).toHaveText('colado.svg');
  });
});

test.describe('desempenho', () => {
  test('imagem grande (4000 px) abre e recalcula rápido', async ({ app }) => {
    const png = await app.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 4000; c.height = 1200;
      const x = c.getContext('2d')!;
      x.fillStyle = '#fff'; x.fillRect(0, 0, 4000, 1200);
      x.fillStyle = '#000'; x.font = '900 900px sans-serif'; x.textBaseline = 'middle';
      x.fillText('OBAQ8', 60, 620);
      const b: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
      return Array.from(new Uint8Array(await b.arrayBuffer()));
    });
    const t0 = Date.now();
    await app.setInputFiles('#fileInput', { name: 'grande.png', mimeType: 'image/png', buffer: Buffer.from(png) });
    await expect(app.locator('#fileName')).toHaveText('grande.png');
    await settle(app);
    const open = Date.now() - t0;
    expect((await state(app)).loose).toBe(0);
    // qualidade alta + slider: cada passo precisa ser rápido para arrastar sem travar
    const sec = app.locator('details.fold', { hasText: 'Logo e placa' });
    await sec.locator('summary').click();
    await app.selectOption('#quality', '2200');
    await settle(app);
    const ms = await app.evaluate(async () => {
      const el = document.getElementById('thick') as HTMLInputElement;
      const t = performance.now();
      for (const v of ['3', '3.5', '4', '4.5']) {
        el.value = v; el.dispatchEvent(new Event('input'));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      return (performance.now() - t) / 4;
    });
    console.log(`abrir 4000 px: ${open} ms; passo do slider em qualidade alta: ${ms.toFixed(0)} ms`);
    expect(open).toBeLessThan(6000);
    expect(ms).toBeLessThan(400);
  });
});

test('barra de cima cabe numa linha (do monitor grande ao tablet)', async ({ app }) => {
  for (const w of [1920, 1761, 1601, 1440, 1366, 1351, 1280, 1181, 1100, 1024, 900]) {
    await app.setViewportSize({ width: w, height: 800 });
    await app.waitForTimeout(50);
    const h = await app.locator('header.top').evaluate((e) => e.getBoundingClientRect().height);
    expect(h, `largura ${w}`).toBeLessThan(60);
  }
});

test('todo botão tem nome acessível', async ({ app }) => {
  const sem = await app.evaluate(() => [...document.querySelectorAll('button, [role=tab], label.btn')]
    .filter((b) => (b as HTMLElement).offsetParent !== null)
    .filter((b) => !(b.getAttribute('aria-label') || b.textContent?.trim() || b.getAttribute('title')))
    .map((b) => b.outerHTML.slice(0, 80)));
  expect(sem).toEqual([]);
});
