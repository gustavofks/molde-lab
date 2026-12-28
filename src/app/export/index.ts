/** Janela Exportar: SVG ou G-code de uma placa. */
import { buildGcode, buildSVG, cutLengthMm, type ExportInput } from '../../core';
import { saveText } from '../files';
import { S, getTrace, updateThin } from '../state';
import { $, fmt, toast } from '../util';
import { setPreview, simulate, stopSim } from './preview';

let fmtSel: 'svg' | 'gcode' = 'svg';
let last = { text: '', name: '', mime: 'text/plain' };
const baseName = () => (S.name || 'logo').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w\- ]+/g, '').trim() || 'logo';

function input(): ExportInput | null {
  const g = S.g, r = S.res, t = getTrace();
  if (!g || !r || !t) return null;
  return { g, doc: S.doc, trace: t, dots: r.dots, name: S.name };
}

function filetesText() {
  const auto = S.doc.bridges.filter((b) => b.auto).length, man = S.doc.bridges.length - auto;
  const parts: string[] = [];
  if (S.res?.nFiletes) parts.push(`${S.res.nFiletes} de linha`);
  if (auto) parts.push(`${auto} por letra`);
  if (man) parts.push(`${man} livre${man === 1 ? '' : 's'}`);
  return parts.join(' + ') || '0';
}

function fill() {
  const x = input();
  if (!x || !S.res) return;
  const gc = buildGcode(x);
  setPreview(gc, fmtSel === 'gcode');
  const { g, doc } = x;
  const rows = [`<dt>Placa</dt><dd>${fmt(g.W / g.ppm)} × ${fmt(g.H / g.ppm)} mm</dd>`,
    `<dt>Filetes</dt><dd>${filetesText()}</dd>`];
  if (x.dots.length) rows.push(`<dt>Bolinhas</dt><dd>${x.dots.length / 2} × Ø${fmt(doc.dots.d)} mm</dd>`);
  rows.push(`<dt>Comprimento de corte</dt><dd>${fmt(cutLengthMm(x) / 1000, 2)} m</dd>`);
  if (fmtSel === 'svg') {
    last = { text: buildSVG(x), name: baseName() + '_corte.svg', mime: 'image/svg+xml' };
    rows.push(`<dt>Arquivo</dt><dd>${fmt(new Blob([last.text]).size / 1024, 0)} KB · linha ${doc.color}</dd>`);
    $('exNote').innerHTML = `No <b>LaserGRBL</b>: Arquivo › Abrir, escolha o .svg e confira se o tamanho ficou ${fmt(g.W / g.ppm)} × ${fmt(g.H / g.ppm)} mm antes de cortar.`;
    $('exSave').textContent = 'Baixar .svg';
  } else {
    last = { text: gc.code, name: baseName() + '_grbl.nc', mime: 'text/plain' };
    rows.push(`<dt>Máquina</dt><dd>${doc.machine.power}% · ${doc.machine.speed} mm/min · ${doc.machine.passes}×</dd>`);
    rows.push(`<dt>Tempo estimado</dt><dd>~${Math.max(1, Math.round(gc.minutes))} min</dd>`);
    $('exNote').innerHTML = 'Corta furos e letras primeiro e o contorno da placa por último. Origem no <b>canto inferior esquerdo</b>.' +
      ' Teste numa sobra antes.';
    $('exSave').textContent = 'Baixar G-code';
  }
  $('exInfo').innerHTML = rows.join('');
  const loose = S.res.loose, thin = updateThin()?.spots.length ?? 0;
  const w = $('exWarn');
  const msgs: string[] = [];
  if (loose) msgs.push(`<b style="color:var(--bad)">Atenção:</b> ${loose} peça${loose > 1 ? 's' : ''} ainda vai${loose > 1 ? 'o' : ''} cair. Veja em vermelho na aba Editar.`);
  if (thin) msgs.push(`<b class="thin-word">${thin} ponto${thin > 1 ? 's' : ''} fino${thin > 1 ? 's' : ''}</b>: confira em rosa na aba Editar (clique no aviso do resumo para ir até ele${thin > 1 ? 's' : ''}).`);
  w.hidden = !msgs.length;
  w.innerHTML = msgs.join('<br>');
  ($('exCode') as HTMLTextAreaElement).value = last.text.length > 200000 ? last.text.slice(0, 200000) + '\n… (cortado na visualização; o arquivo completo vai no download e na cópia)' : last.text;
}
function open() { fill(); $('exportModal').hidden = false; $('exSave').focus(); }
function close() { stopSim(); $('exportModal').hidden = true; $('exportBtn').focus(); }

export function bindExport() {
  document.querySelectorAll<HTMLInputElement>('input[name=exFmt]').forEach((r) => r.addEventListener('change', () => { fmtSel = r.value as 'svg' | 'gcode'; fill(); }));
  $('exportBtn').addEventListener('click', open);
  $('exSim').addEventListener('click', simulate);
  $('exClose').addEventListener('click', close);
  $('exportModal').addEventListener('click', (e) => { if (e.target === $('exportModal')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('exportModal').hidden) close(); });
  $('exCopy').addEventListener('click', () => {
    const ta = $('exCode') as HTMLTextAreaElement;
    const fallback = () => { ta.focus(); ta.select(); toast('Código selecionado. Use Ctrl+C para copiar.'); };
    try { navigator.clipboard.writeText(last.text).then(() => toast('Copiado'), fallback); } catch { fallback(); }
  });
  $('exSave').addEventListener('click', () => {
    try { saveText(last.name, last.text, last.mime); toast('Arquivo salvo'); close(); }
    catch { toast('Não deu para baixar. Use “Copiar código”.'); }
  });
}
