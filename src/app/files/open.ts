/** Abrir logo: PDF/AI, SVG, imagem ou projeto (botão, arrastar, colar). */
import { autoThreshold, pdfOpsToVector, type GrayImage } from '../../core';
import { S, setSource } from '../state';
import { svgToVector } from '../svgload';
import { $, toGray, toast } from '../util';
import { loadExample } from './examples';
import { loadImageUrl } from './image';
import { afterLoad, pdfFile, showPages } from './loaded';
import { loadProject } from './project';

async function loadPdf(f: File, pageNo = 1) {
  toast('Abrindo PDF…');
  try {
    const pdfjs = await import('pdfjs-dist');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
    pageNo = Math.min(Math.max(1, pageNo), pdf.numPages);
    const page = await pdf.getPage(pageNo);
    const pg = pdf.numPages > 1 ? `, página ${pageNo} de ${pdf.numPages}` : '';
    const vp0 = page.getViewport({ scale: 1 });
    // 1º: as curvas do arquivo (corte idêntico ao desenho do Corel)
    const ops = await page.getOperatorList();
    const v = pdfOpsToVector(ops.fnArray, ops.argsArray, pdfjs.OPS as unknown as Record<string, number>, vp0.transform);
    const why = v.stats.text ? 'tem texto que não virou curva' : v.stats.images ? 'tem imagem dentro' : v.stats.strokes ? 'tem contorno só de traço (sem preenchimento)' : !v.fills.length ? 'não tem desenho vetorial' : '';
    if (!why) {
      setSource({ kind: 'vector', ...v }, f.name, false);
      if (S.g && S.g.lbox) {
        afterLoad(f.name);
        showPages(f, pdf.numPages, pageNo);
        toast(`PDF aberto como vetor (curvas originais)${pg}`);
        return;
      }
    }
    // 2º: imagem da página

    const scale = Math.min(12, 4000 / Math.max(vp0.width, vp0.height));
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: x, viewport: vp }).promise;
    const gray = toGray(c);
    applyAuto(gray);
    setSource({ kind: 'raster', img: gray }, f.name, false);
    afterLoad(f.name);
    showPages(f, pdf.numPages, pageNo);
    toast(`PDF aberto como imagem${pg}: ${why || 'sem desenho vetorial'}. No Corel, converta tudo em curvas (Ctrl+Q) para cortar pelo vetor. Para usar só um logo da página: Recortar parte do arquivo.`);
  } catch (err) {
    console.error(err);
    toast('Não consegui abrir esse PDF. Exporte o logo como PNG ou SVG e tente de novo.');
  }
}

export async function loadFile(f: File | undefined | null) {
  if (!f) return;
  if (/json$/i.test(f.type) || /\.json$/i.test(f.name)) return loadProject(f);
  if (/pdf$/i.test(f.type) || /\.(pdf|ai)$/i.test(f.name)) return loadPdf(f);
  if (/\.(cdr|eps|zip)$/i.test(f.name)) { toast('Arquivo do Corel não abre direto. No Corel: Arquivo › Exportar › PDF (ou PNG).'); return; }
  if (!/^image\//.test(f.type) && !/\.(png|jpe?g|webp|svg|bmp|gif)$/i.test(f.name)) {
    // projeto salvo com outro nome/extensão
    if ((await f.slice(0, 40).text()).includes('"formato":"corta-svg"')) return loadProject(f);
    toast('Use PDF, AI, PNG, JPG, SVG ou um projeto .corta.json.');
    return;
  }
  let why = '';
  if (/svg/i.test(f.type) || /\.svg$/i.test(f.name)) {
    const r = svgToVector(await f.text());
    if (r.v) {
      setSource({ kind: 'vector', ...r.v }, f.name, false);
      if (S.g?.lbox) {
        afterLoad(f.name);
        toast('SVG aberto como vetor (curvas originais)');
        return;
      }
      why = 'não tem desenho vetorial';
    } else why = r.why ?? '';
  }
  const url = URL.createObjectURL(f);
  try {
    const gray = toGray(await loadImageUrl(url));
    const inv = applyAuto(gray);
    setSource({ kind: 'raster', img: gray }, f.name || 'logo colado', false);
    afterLoad(f.name || 'logo colado');
    const n = S.g?.islands ?? 0;
    toast((why ? `SVG aberto como imagem: ${why}.` : n ? `Logo aberto: ${n} peça${n > 1 ? 's' : ''} precisavam de filete` : 'Logo aberto') + (inv ? ' Fundo escuro: cores invertidas.' : ''));
  } catch {
    toast('Não consegui abrir essa imagem. Tente PNG ou JPG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function bindFiles() {
  const input = $('fileInput') as HTMLInputElement;
  input.addEventListener('change', () => { loadFile(input.files?.[0]); input.value = ''; });
  const work = $('work');
  let depth = 0;
  work.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; $('drop').hidden = false; });
  work.addEventListener('dragover', (e) => e.preventDefault());
  work.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('drop').hidden = true; } });
  work.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; $('drop').hidden = true; loadFile(e.dataTransfer?.files?.[0]); });
  window.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files ?? [])].find((x) => /^image\/|pdf/.test(x.type));
    if (f) { e.preventDefault(); loadFile(f); }
  });
  $('pdfPage').addEventListener('change', (e) => { if (pdfFile) loadPdf(pdfFile, +(e.target as HTMLSelectElement).value); });
  $('testLogo').addEventListener('change', (e) => loadExample((e.target as HTMLSelectElement).value));
  $('bannerClose').addEventListener('click', () => { $('banner').hidden = true; });
}

/** Limiar automático (Otsu) e inverter, para imagem nova. Devolve se inverteu. */
export function applyAuto(img: GrayImage) {
  const a = autoThreshold(img);
  S.doc.threshold = a.threshold;
  S.doc.invert = a.invert;
  return a.invert;
}
