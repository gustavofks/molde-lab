/** O que muda na tela depois de abrir um logo. */
import { S } from '../state';
import { $ } from '../util';
import { V, fit } from '../view';

export function afterLoad(name: string, isTest = false) {
  if (!isTest) $('banner').hidden = true;
  showPages(null);
  V.autoFit = true;
  fit();
  $('fileName').textContent = name;
  const vec = S.src?.kind === 'vector';
  $('srcKind').textContent = vec ? 'vetor' : 'imagem';
  $('srcKind').title = vec ? 'Curvas originais do arquivo: o corte sai igual ao desenho' : 'Contorno redesenhado a partir da imagem';
  $('srcKind').dataset.kind = vec ? 'vector' : 'raster';
}

/** PDF aberto agora (para trocar de página). */
export let pdfFile: File | null = null;
export function showPages(f: File | null, n = 1, cur = 1) {
  pdfFile = n > 1 ? f : null;
  $('pageRow').hidden = n <= 1;
  if (n > 1) {
    const sel = $('pdfPage') as HTMLSelectElement;
    sel.innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i + 1}">Página ${i + 1} de ${n}</option>`).join('');
    sel.value = String(cur);
    const det = $('pageRow').closest('details');
    if (det) det.open = true;
  }
}
