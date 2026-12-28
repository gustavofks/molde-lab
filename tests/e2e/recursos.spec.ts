import { readFileSync } from 'node:fs';
import { expect, multiPdf, settle, test } from './helpers';

test.describe('traço fino', () => {
  test('estilo Estêncil sai limpo (fiapos absorvidos)', async ({ app }) => {
    await settle(app);
    await expect(app.locator('#status')).not.toContainText('fino');
  });

  test('filete de 2 mm acusa quando o PVC mínimo é 2; clicar leva até ele; limite 0 desliga', async ({ app }) => {
    await app.click('.preset[data-preset="minimo"]');
    await app.locator('details.fold', { hasText: 'Traço fino' }).locator('summary').click();
    await app.locator('#minPvc').fill('2');
    await app.locator('#minPvc').press('Enter');
    await settle(app);
    const pill = app.locator('#thinNext');
    await expect(pill).toContainText('pontos finos');
    const s0 = await app.evaluate(() => window.cortaView.scale);
    await pill.click();
    await expect(app.locator('#toast')).toContainText('PVC com');
    expect(await app.evaluate(() => window.cortaView.scale)).toBeGreaterThan(s0 * 2);
    // aviso também no exportar
    await app.click('#exportBtn');
    await expect(app.locator('#exWarn')).toContainText('fino');
    await app.keyboard.press('Escape');
    // desligar
    await app.locator('#minPvc').fill('0');
    await app.locator('#minPvc').press('Enter');
    await expect(app.locator('#thinNext')).toHaveCount(0);
  });
});

test.describe('filetes por letra', () => {
  const auto = (app: import('@playwright/test').Page) => app.evaluate(() => {
    const b = window.corta.doc.bridges as { auto?: boolean }[];
    return { auto: b.filter((x) => x.auto).length, manual: b.filter((x) => !x.auto).length, lines: window.corta.doc.lines.length, loose: window.corta.res.loose };
  });

  test('estilo Por letra: sem linhas, filetes automáticos, nada cai', async ({ app }) => {
    await app.click('.preset[data-preset="letra"]');
    await settle(app);
    const s = await auto(app);
    expect(s).toMatchObject({ lines: 0, manual: 0, loose: 0 });
    expect(s.auto).toBeGreaterThan(20);
    await expect(app.locator('#perLetterField')).toBeVisible();
    await expect(app.locator('#modeField')).toBeHidden();
    await expect(app.locator('#editsInfo')).toContainText('Dica');
    // 1 por letra: menos filetes
    await app.locator('#perLetter').fill('1');
    await settle(app);
    expect((await auto(app)).auto).toBeLessThan(s.auto);
    expect((await auto(app)).loose).toBe(0);
  });

  test('mexer num filete automático vira ajuste à mão; Redistribuir mantém', async ({ app }) => {
    await app.click('.preset[data-preset="letra"]');
    await settle(app);
    const before = await auto(app);
    // seleciona o primeiro filete e move com a seta
    await app.evaluate(() => { const b = window.corta.doc.bridges[0]; window.corta.sel = { kind: 'bridge', id: b.id }; });
    await app.keyboard.press('ArrowDown');
    await settle(app);
    let s = await auto(app);
    expect(s.manual).toBe(1);
    expect(s.auto).toBe(before.auto - 1);
    await expect(app.locator('#editsInfo')).toContainText('Ajustes à mão');
    await app.click('#redistribute');
    await settle(app);
    s = await auto(app);
    expect(s.manual).toBe(1);
    expect(s.auto).toBeGreaterThan(20);
    // voltar para Estêncil tira os automáticos e mantém o feito à mão
    await app.click('.preset[data-preset="estencil"]');
    await settle(app);
    s = await auto(app);
    expect(s).toMatchObject({ auto: 0, manual: 1, lines: 2 });
  });

  test('exportar mostra os filetes por letra', async ({ app }) => {
    await app.click('.preset[data-preset="letra"]');
    await settle(app);
    await app.click('#exportBtn');
    await expect(app.locator('#exInfo')).toContainText('por letra');
  });
});

test.describe('projeto', () => {
  test('salvar (botão e Ctrl+S) e abrir de novo com tudo igual', async ({ app }) => {
    // ajustes: estilo Faixas + um filete livre + potência
    await app.click('.preset[data-preset="faixas"]');
    await app.evaluate(() => { window.corta.doc.bridges.push({ id: 900, x1: 50, y1: 5, x2: 50, y2: 40, w: 2 }); window.corta.doc.machine.power = 77; });
    await settle(app);
    const before = await app.evaluate(() => JSON.stringify({ l: window.corta.doc.lines, b: window.corta.doc.bridges, p: window.corta.doc.machine.power }));
    const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#saveBtn')]);
    expect(dl.suggestedFilename()).toBe('MOLDE LAB.corta.json');
    const path = (await dl.path())!;
    // Ctrl+S também salva
    const [dl2] = await Promise.all([app.waitForEvent('download'), app.keyboard.press('Control+s')]);
    expect(dl2.suggestedFilename()).toMatch(/\.corta\.json$/);
    // troca o logo e abre o projeto
    await app.locator('details.fold', { hasText: 'Logo e placa' }).locator('summary').click();
    await app.selectOption('#testLogo', 'padaria');
    await settle(app);
    await app.setInputFiles('#fileInput', { name: dl.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(path) });
    await expect(app.locator('#toast')).toContainText('Projeto aberto');
    await settle(app);
    const after = await app.evaluate(() => JSON.stringify({ l: window.corta.doc.lines, b: window.corta.doc.bridges, p: window.corta.doc.machine.power }));
    expect(after).toBe(before);
    await expect(app.locator('#fileName')).toHaveText('MOLDE LAB');
    await expect(app.locator('#srcKind')).toHaveText('vetor');
    await expect(app.locator('#status')).toContainText('362,0 × 45,0 mm');
  });

  test('projeto com logo em imagem guarda a imagem', async ({ app }) => {
    await app.setInputFiles('#fileInput', 'tests/fixtures/molde-lab.png');
    await settle(app);
    const g0 = await app.evaluate(() => ({ W: window.corta.g.W, H: window.corta.g.H, islands: window.corta.g.islands }));
    const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#saveBtn')]);
    expect(dl.suggestedFilename()).toBe('molde-lab.corta.json');
    await app.reload();
    await settle(app);
    // sem extensão (como o Playwright guarda): reconhece pelo conteúdo
    await app.setInputFiles('#fileInput', { name: 'baixado', mimeType: '', buffer: readFileSync((await dl.path())!) });
    await expect(app.locator('#fileName')).toHaveText('molde-lab.png');
    await settle(app);
    expect(await app.evaluate(() => ({ W: window.corta.g.W, H: window.corta.g.H, islands: window.corta.g.islands }))).toEqual(g0);
    await expect(app.locator('#srcKind')).toHaveText('imagem');
  });

  test('JSON que não é projeto mostra aviso', async ({ app }) => {
    await app.setInputFiles('#fileInput', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await expect(app.locator('#toast')).toContainText('não é um projeto');
  });
});

test.describe('meu padrão', () => {
  test('guardar, reabrir o programa com ele, aplicar e voltar ao de fábrica', async ({ app }) => {
    const sec = app.locator('details.fold', { hasText: 'Meu padrão' });
    await sec.locator('summary').click();
    await expect(app.locator('#defaultsState')).toHaveText('de fábrica');
    // muda estilo e potência e guarda
    await app.click('.preset[data-preset="faixas"]');
    await app.locator('details.fold', { hasText: 'Máquina GRBL' }).locator('summary').click();
    await app.locator('#gPower').fill('42');
    await app.locator('#gPower').press('Enter');
    await sec.locator('#defSave').click();
    await expect(app.locator('#defaultsState')).toHaveText('seu');
    // programa novo já abre assim
    await app.reload();
    await settle(app);
    expect(await app.evaluate(() => ({ p: window.corta.doc.machine.power, b: window.corta.doc.bands, l: window.corta.doc.lines.length }))).toEqual({ p: 42, b: 5, l: 4 });
    await expect(app.locator('.preset[data-preset="faixas"]')).toHaveAttribute('aria-pressed', 'true');
    // muda e aplica o padrão de novo
    await app.click('.preset[data-preset="estencil"]');
    await settle(app);
    await app.locator('details.fold', { hasText: 'Meu padrão' }).locator('summary').click();
    await app.click('#defApply');
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.bands)).toBe(5);
    // de fábrica
    await app.click('#defClear');
    await settle(app);
    expect(await app.evaluate(() => ({ p: window.corta.doc.machine.power, b: window.corta.doc.bands }))).toEqual({ p: 100, b: 3 });
    await expect(app.locator('#defaultsState')).toHaveText('de fábrica');
    await app.reload();
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.machine.power)).toBe(100);
  });
});

test.describe('chapa', () => {
  test('repete o logo, enche a chapa e baixa SVG/G-code da chapa', async ({ app }) => {
    await app.click('#sheetBtn');
    await expect(app.locator('#sheetModal')).toBeVisible();
    // chapa padrão 400 × 400: placa de 362 × 45 cabe várias vezes (já abre cheia)
    await expect(app.locator('#sheetInfo')).toContainText('placas');
    const qty = app.locator('#sheetList input[data-qty="0"]');
    const full = Number(await qty.inputValue());
    expect(full).toBeGreaterThanOrEqual(7);
    await qty.fill('2');
    await qty.press('Enter');
    await expect(app.locator('#sheetInfo')).toContainText('2 placas');
    await app.locator('#sheetList .sheet-row').first().getByRole('button', { name: 'Encher' }).click();
    expect(Number(await qty.inputValue())).toBe(full);
    // chapa menor: placas giram para caber e o resto é avisado
    await app.locator('#shW').fill('300');
    await app.locator('#shW').press('Enter');
    await expect(app.locator('#sheetList')).toContainText('não coube');
    await app.uncheck('#shRotate');
    await expect(app.locator('#sheetInfo')).toContainText('Nenhuma placa');
    await app.check('#shRotate');
    await app.locator('#shW').fill('400');
    await app.locator('#shW').press('Enter');
    const [svg] = await Promise.all([app.waitForEvent('download'), app.click('#sheetSvg')]);
    expect(svg.suggestedFilename()).toMatch(/_chapa_\d+placas\.svg$/);
    const text = readFileSync((await svg.path())!, 'utf8');
    expect(text.match(/<g id="placa-\d+">/g)).toHaveLength(full);
    expect(text).toContain('width="400.000mm"');
    const [gc] = await Promise.all([app.waitForEvent('download'), app.click('#sheetGcode')]);
    expect(gc.suggestedFilename()).toMatch(/\.nc$/);
    expect(readFileSync((await gc.path())!, 'utf8')).toContain(`${full} placa(s)`);
    await app.keyboard.press('Escape');
    await expect(app.locator('#sheetModal')).toBeHidden();
  });

  test('junta outro projeto salvo na mesma chapa', async ({ app }) => {
    // salva o projeto atual com outro estilo e adiciona como segundo logo
    await app.click('.preset[data-preset="faixas"]');
    await settle(app);
    const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#saveBtn')]);
    await app.click('.preset[data-preset="estencil"]');
    await settle(app);
    await app.click('#sheetBtn');
    const qty0 = app.locator('#sheetList input[data-qty="0"]');
    await qty0.fill('3');
    await qty0.press('Enter');
    await app.setInputFiles('#sheetAdd', { name: 'outro.corta.json', mimeType: 'application/json', buffer: readFileSync((await dl.path())!) });
    await expect(app.locator('#sheetList .sheet-row')).toHaveCount(2);
    const qty1 = app.locator('#sheetList input[data-qty="1"]');
    await qty1.fill('2');
    await qty1.press('Enter');
    await expect(app.locator('#sheetInfo')).toContainText('5 placas');
    await app.locator('#sheetList .sheet-row').nth(1).getByRole('button', { name: 'Tirar' }).click();
    await expect(app.locator('#sheetList .sheet-row')).toHaveCount(1);
    await expect(app.locator('#sheetInfo')).toContainText('3 placas');
  });
});

test.describe('SVG vetorial', () => {
  const open = async (app: import('@playwright/test').Page, name: string, svg: string) => {
    await app.setInputFiles('#fileInput', { name, mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await expect(app.locator('#fileName')).toHaveText(name);
    await settle(app);
  };

  test('estilo por classe CSS, transformação, <use> e círculo viram vetor', async ({ app }) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 400 120" width="400" height="120">
      <style>.st0{fill:#111}.claro{fill:#fff}</style>
      <defs><path id="anel" d="M0 0h60v60H0z M15 15v30h30V15z" fill-rule="evenodd"/></defs>
      <g transform="translate(20 30)"><use xlink:href="#anel" class="st0"/></g>
      <use href="#anel" x="100" y="30" class="st0"/>
      <circle cx="250" cy="60" r="30" class="st0"/><circle cx="250" cy="60" r="12" class="claro"/>
      <rect x="300" y="30" width="80" height="60" rx="8" fill="rgb(20,20,20)" transform="rotate(5 340 60)"/>
    </svg>`;
    await open(app, 'formas.svg', svg);
    await expect(app.locator('#srcKind')).toHaveText('vetor');
    // 2 anéis + o círculo branco por cima = 3 miolos
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(3);
    expect(await app.evaluate(() => window.corta.res.loose)).toBe(0);
  });

  test('SVG com texto abre como imagem e avisa', async ({ app }) => {
    await open(app, 'texto.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect x="10" y="10" width="280" height="80"/><text x="20" y="60" fill="#fff" font-size="40">OI</text></svg>');
    await expect(app.locator('#srcKind')).toHaveText('imagem');
    await expect(app.locator('#toast')).toContainText('texto');
  });

  test('script e on* do SVG não rodam', async ({ app }) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" onload="window.__pwn=1">
      <script>window.__pwn=2</script>
      <rect x="10" y="10" width="280" height="80" onmouseover="window.__pwn=3"/>
      <foreignObject><iframe xmlns="http://www.w3.org/1999/xhtml" src="javascript:parent.__pwn=4"></iframe></foreignObject>
      <a href="javascript:window.__pwn=5"><rect x="20" y="20" width="10" height="10" fill="#fff"/></a>
    </svg>`;
    await open(app, 'mau.svg', svg);
    await app.waitForTimeout(300);
    expect(await app.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
    await expect(app.locator('#srcKind')).toHaveText('vetor');
  });
});

test.describe('recuperar trabalho', () => {
  test('depois de fechar, oferece continuar; começar do zero apaga', async ({ app }) => {
    await expect(app.locator('#recover')).toBeHidden();
    await app.setInputFiles('#fileInput', 'tests/fixtures/molde-lab.png');
    await settle(app);
    await app.evaluate(() => { window.corta.doc.bridges.push({ id: 777, x1: 30, y1: 5, x2: 30, y2: 40, w: 2 }); });
    await app.click('.preset[data-preset="faixas"]');
    await settle(app);
    await app.waitForTimeout(1500); // salvamento automático
    await app.reload();
    await settle(app);
    await expect(app.locator('#recover')).toBeVisible();
    await expect(app.locator('#recoverName')).toContainText('molde-lab.png');
    await app.click('#recoverYes');
    await expect(app.locator('#fileName')).toHaveText('molde-lab.png');
    await settle(app);
    expect(await app.evaluate(() => ({ b: window.corta.doc.bands, id: window.corta.doc.bridges.some((b: { id: number }) => b.id === 777) }))).toEqual({ b: 5, id: true });
    // começar do zero
    await app.reload();
    await settle(app);
    await app.click('#recoverNo');
    await expect(app.locator('#recover')).toBeHidden();
    await app.reload();
    await settle(app);
    await expect(app.locator('#recover')).toBeHidden();
  });

  test('logo de teste não é guardado', async ({ app }) => {
    await app.click('.preset[data-preset="faixas"]');
    await app.waitForTimeout(1500);
    await app.reload();
    await settle(app);
    await expect(app.locator('#recover')).toBeHidden();
  });
});

test.describe('limiar automático', () => {
  const png = (app: import('@playwright/test').Page, bg: string, fg: string) => app.evaluate(async ([bg, fg]) => {
    const c = document.createElement('canvas');
    c.width = 800; c.height = 300;
    const x = c.getContext('2d')!;
    x.fillStyle = bg; x.fillRect(0, 0, 800, 300);
    x.fillStyle = fg; x.fillRect(100, 60, 600, 180);
    x.fillStyle = bg; x.fillRect(200, 120, 400, 60);
    const b: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  }, [bg, fg] as const);

  test('fundo cinza: acha o logo sozinho', async ({ app }) => {
    const data = await png(app, '#b4b4b4', '#3c3c3c');
    await app.setInputFiles('#fileInput', { name: 'cinza.png', mimeType: 'image/png', buffer: Buffer.from(data) });
    await expect(app.locator('#fileName')).toHaveText('cinza.png');
    await settle(app);
    // com 50% fixo o fundo cinza (180) seria fundo e o logo (60) desenho; o automático fica entre os dois
    const t = await app.evaluate(() => window.corta.doc.threshold);
    expect(t).toBeGreaterThan(60);
    expect(t).toBeLessThan(180);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(1);
  });

  test('fundo escuro: inverte sozinho', async ({ app }) => {
    const data = await png(app, '#101010', '#f0f0f0');
    await app.setInputFiles('#fileInput', { name: 'escuro.png', mimeType: 'image/png', buffer: Buffer.from(data) });
    await expect(app.locator('#toast')).toContainText('invertidas');
    await settle(app);
    expect(await app.evaluate(() => window.corta.doc.invert)).toBe(true);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(1);
    // botão Automático com imagem já aberta
    await app.locator('details.fold', { hasText: 'Logo e placa' }).locator('summary').click();
    await app.locator('#threshold').fill('20');
    await app.click('#thrAuto');
    await expect(app.locator('#toast')).toContainText('Limite automático');
    await expect(app.locator('#invert')).toBeChecked();
  });
});

test.describe('recortar e páginas', () => {
  // dois anéis lado a lado: o arquivo tem 2 miolos; recortando a metade esquerda, 1
  const twoRings = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><path fill-rule="evenodd" d="M20 20h140v80H20z M60 45h60v30H60z"/><path fill-rule="evenodd" d="M240 20h140v80H240z M280 45h60v30H280z"/></svg>';

  test('recortar só um dos logos do arquivo e voltar ao inteiro', async ({ app }) => {
    await app.setInputFiles('#fileInput', { name: 'dois.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(twoRings) });
    await settle(app);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(2);
    await app.locator('details.fold', { hasText: 'Logo e placa' }).locator('summary').click();
    await app.click('#cropBtn');
    await expect(app.locator('#cropModal')).toBeVisible();
    await expect(app.locator('#cropUse')).toBeDisabled();
    const b = (await app.locator('#cropCv').boundingBox())!;
    // metade esquerda da área desenhada
    await app.mouse.move(b.x + 10, b.y + 10);
    await app.mouse.down();
    await app.mouse.move(b.x + b.width / 2, b.y + b.height - 10, { steps: 5 });
    await app.mouse.up();
    await app.click('#cropUse');
    await settle(app);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(1);
    await expect(app.locator('#cropState')).toHaveText('recortado');
    // desfazer volta ao arquivo inteiro
    await app.keyboard.press('Control+z');
    await settle(app);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(2);
    await app.keyboard.press('Control+y');
    await settle(app);
    await app.click('#cropBtn');
    await app.click('#cropAll');
    await settle(app);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(2);
    await expect(app.locator('#cropState')).toHaveText('');
  });

  test('PDF com várias páginas: escolher a página', async ({ app }) => {
    const p1 = '0 0 0 rg 20 20 260 80 re f 1 1 1 rg 60 45 180 30 re f';
    const p2 = '0 0 0 rg 20 20 260 80 re f 1 1 1 rg 40 45 60 30 re f 1 1 1 rg 200 45 60 30 re f';
    await app.setInputFiles('#fileInput', { name: 'paginas.pdf', mimeType: 'application/pdf', buffer: multiPdf([p1, p2]) });
    await expect(app.locator('#pageRow')).toBeVisible({ timeout: 15_000 });
    await settle(app);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(1);
    await app.selectOption('#pdfPage', '2');
    await expect(app.locator('#toast')).toContainText('página 2 de 2');
    await settle(app);
    expect(await app.evaluate(() => window.corta.g.islands)).toBe(2);
    // outro arquivo esconde a escolha de página
    await app.setInputFiles('#fileInput', 'tests/fixtures/molde-lab.png');
    await expect(app.locator('#pageRow')).toBeHidden();
  });
});

test.describe('máquina', () => {
  test('kerf encolhe o corte no arquivo; ar põe M8/M9 no G-code', async ({ app }) => {
    const svgArea = async () => {
      await app.click('#exportBtn');
      await app.locator('label:has(#exSvg)').click();
      const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#exSave')]);
      const svg = readFileSync((await dl.path())!, 'utf8');
      // soma dos comprimentos dos contornos do logo
      const d = svg.match(/<path id="logo"[^>]* d="([^"]+)"/)![1];
      let len = 0;
      for (const sub of d.split('Z')) {
        const pts = [...sub.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
        for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; len += Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]); }
      }
      return len;
    };
    const sem = await svgArea();
    await app.locator('details.fold', { hasText: 'Máquina GRBL' }).locator('summary').click();
    await app.locator('#gKerf').fill('0.3');
    await app.locator('#gKerf').press('Enter');
    await app.check('#gAir');
    const com = await svgArea();
    expect(com).toBeLessThan(sem);
    await app.click('#exportBtn');
    await app.locator('label:has(#exGcode)').click();
    const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#exSave')]);
    const g = readFileSync((await dl.path())!, 'utf8').split('\n');
    expect(g).toContain('M8');
    expect(g).toContain('M9');
  });
});

test('exportar: prévia do corte desenha e simula', async ({ app }) => {
  await app.click('#exportBtn');
  await app.locator('label:has(#exGcode)').click();
  const ink = () => app.evaluate(() => {
    const c = document.getElementById('exPrev') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let red = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) red++;
    return red;
  });
  await app.waitForTimeout(100);
  const full = await ink();
  expect(full).toBeGreaterThan(200);
  await app.click('#exSim');
  await expect(app.locator('#exSim')).toContainText('Parar');
  await app.waitForTimeout(600);
  expect(await ink()).toBeLessThan(full);
  await app.click('#exSim');
  await expect(app.locator('#exSim')).toContainText('Simular');
});

test('perfil da máquina troca S e M3/M4; mexer à mão vira Personalizado', async ({ app }) => {
  await app.locator('details.fold', { hasText: 'Máquina GRBL' }).locator('summary').click();
  const profile = app.locator('#machineProfile');
  await expect(profile).toHaveValue('grbl11');
  await profile.selectOption('grbl09');
  await expect(app.locator('#gSmax')).toHaveValue('255');
  await expect(app.locator('#gM4')).not.toBeChecked();
  await app.locator('#gSmax').fill('500');
  await app.locator('#gSmax').press('Enter');
  await expect(profile.locator('option:checked')).toHaveText('Personalizado');
  await app.keyboard.press('Escape');
  await app.click('#undoBtn');
  await expect(profile).toHaveValue('grbl09');
  await app.click('#undoBtn');
  await expect(profile).toHaveValue('grbl11');
});
