// Janela "Chapa": várias placas numa chapa do tamanho da mesa do laser.
import {
  buildGrid, buildSheetGcode, buildSheetSVG, computeResult, layoutSheet, maxCopies, parseProject, partCutMm, partFrom,
  placePoint, trace, vectorTrace, type Part, type SheetLayout,
} from '../core';
import { projectSource, saveText } from './files';
import { S, getTrace } from './state';
import { $, $in, fmt, toast } from './util';

interface Entry { name: string; part: Part; qty: number; loose: number; current?: boolean }

let extras: Entry[] = [];
let current: Entry | null = null;
let currentQty: number | null = null;
let lay: SheetLayout | null = null;

const entries = () => (current ? [current, ...extras] : extras);
const sheetOpt = () => S.doc.sheet;

function currentPart(): Entry | null {
  const g = S.g, r = S.res, t = getTrace();
  if (!g || !r || !t) return null;
  return { name: S.name, part: partFrom({ g, doc: S.doc, trace: t, dots: r.dots, name: S.name }), qty: 1, loose: r.loose, current: true };
}

function render() {
  const list = entries();
  lay = layoutSheet(list.map((e) => e.part), list.map((e) => e.qty), sheetOpt());
  drawPreview();
  const box = $('sheetList');
  box.innerHTML = '';
  list.forEach((e, i) => {
    const row = document.createElement('div');
    row.className = 'sheet-row';
    const left = lay!.left[i];
    const info = document.createElement('div');
    info.className = 'sheet-name';
    const b = document.createElement('b');
    b.textContent = e.current ? `${e.name} (este)` : e.name;
    const sm = document.createElement('small');
    sm.textContent = `${fmt(e.part.w)} × ${fmt(e.part.h)} mm` + (left ? ` · ${left} não coube${left > 1 ? 'ram' : ''}` : '') + (e.loose ? ` · ${e.loose} peça(s) solta(s)!` : '');
    if (left || e.loose) sm.classList.add('bad');
    info.append(b, sm);
    const qty = document.createElement('div');
    qty.className = 'num qty';
    const inp = document.createElement('input');
    inp.type = 'number'; inp.min = '0'; inp.max = '500'; inp.step = '1'; inp.value = String(e.qty);
    inp.setAttribute('aria-label', `Quantidade de ${e.name}`);
    inp.dataset.qty = String(i);
    inp.addEventListener('change', () => { e.qty = Math.max(0, Math.min(500, Math.round(+inp.value || 0))); if (e.current) currentQty = e.qty; render(); });
    const un = document.createElement('span');
    un.textContent = '×';
    qty.append(inp, un);
    const fill = document.createElement('button');
    fill.className = 'btn small'; fill.type = 'button'; fill.textContent = 'Encher';
    fill.title = 'Quantas desta cabem no espaço que sobra';
    fill.addEventListener('click', () => {
      // aumenta até não caber mais
      const others = list.map((x) => x.qty);
      let n = e.qty;
      for (;;) {
        others[i] = n + 1;
        const l = layoutSheet(list.map((x) => x.part), others, sheetOpt());
        if (l.left.some((v) => v > 0)) break;
        n++;
        if (n > 500) break;
      }
      e.qty = n;
      if (e.current) currentQty = n;
      render();
    });
    row.append(info, qty, fill);
    if (!e.current) {
      const del = document.createElement('button');
      del.className = 'btn small danger'; del.type = 'button'; del.textContent = 'Tirar';
      del.addEventListener('click', () => { extras = extras.filter((x) => x !== e); render(); });
      row.append(del);
    }
    box.append(row);
  });
  const n = lay.placed.length;
  const cut = lay.placed.reduce((s, pl) => s + partCutMm(list[pl.part].part), 0);
  const m = S.doc.machine;
  const min = (cut * m.passes) / Math.max(1, m.speed);
  $('sheetInfo').innerHTML = n
    ? `<b>${n}</b> placa${n > 1 ? 's' : ''} · chapa ${Math.round(lay.usage * 100)}% ocupada · corte <b>${fmt(cut / 1000, 1)} m</b> · ~${Math.max(1, Math.round(min))} min`
    : 'Nenhuma placa na chapa: aumente a quantidade ou o tamanho da chapa.';
  ($('sheetSvg') as HTMLButtonElement).disabled = ($('sheetGcode') as HTMLButtonElement).disabled = !n;
}

function drawPreview() {
  const cv = $('sheetCv') as HTMLCanvasElement;
  const o = sheetOpt(), list = entries();
  const box = cv.parentElement!.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const pad = 12;
  const sc = Math.min((box.width - 2 * pad) / o.w, (box.height - 2 * pad) / o.h);
  const W = Math.round(box.width), H = Math.round(box.height);
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const x = cv.getContext('2d')!;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, W, H);
  const ox = (W - o.w * sc) / 2, oy = (H - o.h * sc) / 2;
  x.fillStyle = '#e9e6de';
  x.fillRect(ox, oy, o.w * sc, o.h * sc);
  x.strokeStyle = 'rgba(0,0,0,.35)';
  x.lineWidth = 1;
  x.setLineDash([4, 3]);
  x.strokeRect(ox + o.margin * sc, oy + o.margin * sc, (o.w - 2 * o.margin) * sc, (o.h - 2 * o.margin) * sc);
  x.setLineDash([]);
  if (!lay) return;
  for (const pl of lay.placed) {
    const p = list[pl.part].part;
    const w = pl.rot ? p.h : p.w, h = pl.rot ? p.w : p.h;
    x.fillStyle = list[pl.part].current ? '#ffffff' : '#f6f2ff';
    x.fillRect(ox + pl.x * sc, oy + pl.y * sc, w * sc, h * sc);
    x.strokeStyle = '#7a7f86';
    x.strokeRect(ox + pl.x * sc + 0.5, oy + pl.y * sc + 0.5, w * sc - 1, h * sc - 1);
    x.beginPath();
    for (const l of p.loops) {
      for (let i = 0; i < l.length; i += 2) {
        const [X, Y] = placePoint(pl, p, l[i], l[i + 1]);
        if (i) x.lineTo(ox + X * sc, oy + Y * sc); else x.moveTo(ox + X * sc, oy + Y * sc);
      }
      x.closePath();
    }
    x.fillStyle = '#262b31';
    x.fill('evenodd');
  }
}

function syncFields() {
  const o = sheetOpt();
  $in('shW').value = String(o.w); $in('shH').value = String(o.h); $in('shGap').value = String(o.gap); $in('shMargin').value = String(o.margin);
  $in('shRotate').checked = o.rotate;
}

export function openSheet() {
  const c = currentPart();
  if (!c) { toast('Espere o cálculo terminar'); return; }
  c.qty = currentQty ?? Math.max(1, maxCopies(c.part, sheetOpt()));
  current = c;
  syncFields();
  $('sheetModal').hidden = false;
  render();
  ($('sheetClose') as HTMLButtonElement).focus();
}

function close() { $('sheetModal').hidden = true; $('sheetBtn').focus(); }

async function addProjects(files: FileList | null) {
  for (const f of [...(files ?? [])]) {
    try {
      const p = parseProject(await f.text());
      const src = await projectSource(p);
      const g = buildGrid(src, p.doc);
      const r = computeResult(g, p.doc);
      const t = g.vec ? vectorTrace(g, r, p.doc) : trace(r.Pf, g.W, g.H, p.doc.smooth);
      const part = partFrom({ g, doc: p.doc, trace: t, dots: r.dots, name: p.nome });
      extras.push({ name: p.nome, part, qty: 1, loose: r.loose });
    } catch (err) {
      toast(`${f.name}: ${(err as Error).message}`);
    }
  }
  render();
}

const base = () => (S.name || 'logo').replace(/\.[a-z0-9.]+$/i, '').replace(/[^\w\- ]+/g, '').trim() || 'logo';

export function bindSheet() {
  $('sheetBtn').addEventListener('click', openSheet);
  $('sheetClose').addEventListener('click', close);
  $('sheetModal').addEventListener('click', (e) => { if (e.target === $('sheetModal')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheetModal').hidden) close(); });
  const num = (id: string, key: 'w' | 'h' | 'gap' | 'margin', min: number, max: number) => $in(id).addEventListener('change', () => {
    const raw = $in(id).value.trim().replace(',', '.');
    const v = +raw;
    if (raw && isFinite(v)) S.doc.sheet[key] = Math.min(max, Math.max(min, v));
    syncFields();
    render();
  });
  num('shW', 'w', 20, 5000); num('shH', 'h', 20, 5000); num('shGap', 'gap', 0, 100); num('shMargin', 'margin', 0, 200);
  $in('shRotate').addEventListener('change', () => { S.doc.sheet.rotate = $in('shRotate').checked; render(); });
  $in('sheetAdd').addEventListener('change', () => { addProjects($in('sheetAdd').files).finally(() => { $in('sheetAdd').value = ''; }); });
  $('sheetSvg').addEventListener('click', () => {
    if (!lay) return;
    const list = entries();
    saveText(`${base()}_chapa_${lay.placed.length}placas.svg`, buildSheetSVG(list.map((e) => e.part), lay, sheetOpt(), S.doc, `${base()} - chapa`), 'image/svg+xml');
    toast('SVG da chapa salvo');
  });
  $('sheetGcode').addEventListener('click', () => {
    if (!lay) return;
    const list = entries();
    saveText(`${base()}_chapa_${lay.placed.length}placas.nc`, buildSheetGcode(list.map((e) => e.part), lay, sheetOpt(), S.doc.machine, base()).code, 'text/plain');
    toast('G-code da chapa salvo');
  });
  new ResizeObserver(() => { if (!$('sheetModal').hidden) drawPreview(); }).observe($('sheetPreview'));
}
