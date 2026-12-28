import {
  buildGrid, computeResult, distribute, gridChanged, letterBridges, maxId, settingsOf, thinSpots, trace, upgradeDoc, vectorTrace,
  type Doc, type Grid, type Result, type Source, type ThinResult, type TraceResult,
} from '../core';

export type View = 'edit' | 'cut' | 'silicone' | 'original';
export type Tool = 'select' | 'line' | 'bridge' | 'toggle' | 'pan';
export type Sel = { kind: 'line' | 'bridge'; id: number } | null;

// ---------- meu padrão (configurações guardadas neste navegador) ----------
const PADRAO = 'corta-padrao';
export function savedDefaults(): Partial<Doc> | null {
  try { const t = localStorage.getItem(PADRAO); return t ? JSON.parse(t) : null; } catch { return null; }
}
export function saveDefaults(doc: Doc) {
  try { localStorage.setItem(PADRAO, JSON.stringify(settingsOf(doc))); return true; } catch { return false; }
}
export function clearDefaults() {
  try { localStorage.removeItem(PADRAO); } catch { /* sem armazenamento */ }
}
/** Doc inicial: o de fábrica com o padrão do usuário por cima. */
export const startDoc = () => upgradeDoc({ ...(savedDefaults() ?? {}), lines: [], bridges: [], overrides: [] });

/** Estado único do app. `doc` é o que entra no desfazer; o resto é derivado ou de interface. */
export const S = {
  doc: startDoc() as Doc,
  src: null as Source | null,
  name: '—',
  isTest: true,
  g: null as Grid | null,
  res: null as Result | null,
  tr: null as TraceResult | null,
  /** traço fino (calculado depois do contorno, sem travar o arraste) */
  thin: null as ThinResult | null,
  view: 'edit' as View,
  tool: 'select' as Tool,
  sel: null as Sel,
  hover: null as Sel,
  snap: true,
  past: [] as string[],
  future: [] as string[],
  nextId: 1,
};

export const newId = () => S.nextId++;

/** Ganchos preenchidos pela interface. */
export const hooks = {
  bitmap: () => {},
  draw: () => {},
  status: () => {},
  panel: () => {},
  /** seleção mudou ou o item selecionado mudou */
  sel: () => {},
  /** o desenho mudou (para o salvamento automático) */
  changed: () => {},
};

let needCompute = false, needBitmap = false, needDraw = false, raf = 0;
let traceTimer: ReturnType<typeof setTimeout> | undefined;

function frame() {
  raf = 0;
  if (needCompute && S.g) {
    needCompute = false;
    S.res = computeResult(S.g, S.doc);
    S.tr = null;
    S.thin = null;
    hooks.status();
    hooks.changed();
    clearTimeout(traceTimer);
    traceTimer = setTimeout(() => { getTrace(); updateThin(); hooks.status(); requestBitmap(); }, 300);
  }
  if (needBitmap) { needBitmap = false; hooks.bitmap(); }
  if (needDraw) { needDraw = false; hooks.draw(); }
}
const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
export function requestCompute() { needCompute = needBitmap = needDraw = true; schedule(); }
export function requestBitmap() { needBitmap = needDraw = true; schedule(); }
export function requestDraw() { needDraw = true; schedule(); }

export function updateThin() {
  if (S.g && S.res && !S.thin) S.thin = thinSpots(S.g, S.res.Pf, S.doc.minPvc, S.doc.minCut);
  return S.thin;
}

export function getTrace(): TraceResult | null {
  if (!S.g || !S.res) return null;
  if (!S.tr) S.tr = S.g.vec ? vectorTrace(S.g, S.res, S.doc) : trace(S.res.Pf, S.g.W, S.g.H, S.doc.smooth);
  return S.tr;
}

/** Recalcula a grade. `layout`: redistribui as linhas. `clearManual`: apaga filetes livres e ajustes. */
export function rebuild(layout: boolean, clearManual = layout) {
  if (!S.src) return;
  S.g = buildGrid(S.src, S.doc);
  if (clearManual) { S.doc.bridges = []; S.doc.overrides = []; }
  if (layout) relayout();
  S.sel = null;
  hooks.panel();
  requestCompute();
}

/** Redistribui só o automático: linhas, ou filetes "por letra" (filetes feitos à mão ficam). */
export function relayout() {
  if (!S.g) return;
  S.doc.lines = distribute(S.g, S.doc, newId);
  const manual = S.doc.bridges.filter((b) => !b.auto);
  S.doc.bridges = S.doc.distMode === 'letter' ? [...letterBridges(S.g, { ...S.doc, bridges: manual }, newId), ...manual] : manual;
  if (S.sel?.kind === 'bridge' && !findSel(S.sel)) S.sel = null;
  S.doc.overrides = [];
  if (S.sel?.kind === 'line') S.sel = null;
}

export function commit() {
  S.past.push(JSON.stringify(S.doc));
  if (S.past.length > 150) S.past.shift();
  S.future = [];
}

function restore(json: string) {
  const prev = S.doc;
  S.doc = JSON.parse(json);
  for (const l of S.doc.lines) if (l.id >= S.nextId) S.nextId = l.id + 1;
  for (const b of S.doc.bridges) if (b.id >= S.nextId) S.nextId = b.id + 1;
  if (S.sel && !findSel(S.sel)) S.sel = null;
  if (S.src && gridChanged(prev, S.doc)) S.g = buildGrid(S.src, S.doc);
  hooks.panel();
  requestCompute();
}
export function undo() { if (!S.past.length) return false; S.future.push(JSON.stringify(S.doc)); restore(S.past.pop()!); return true; }
export function redo() { if (!S.future.length) return false; S.past.push(JSON.stringify(S.doc)); restore(S.future.pop()!); return true; }

export function findSel(sel: Sel) {
  if (!sel) return null;
  return sel.kind === 'line' ? S.doc.lines.find((l) => l.id === sel.id) ?? null : S.doc.bridges.find((b) => b.id === sel.id) ?? null;
}

/** Abre um projeto salvo: logo + doc exatamente como estavam (sem redistribuir). */
export function openProject(src: Source, name: string, doc: Doc) {
  S.src = src;
  S.name = name;
  S.isTest = false;
  S.doc = doc;
  S.nextId = maxId(doc) + 1;
  S.past = [];
  S.future = [];
  rebuild(false, false);
}

/** Carrega uma nova imagem de origem e aplica o layout automático. */
export function setSource(src: Source, name: string, isTest: boolean) {
  S.src = src;
  S.doc.crop = null;
  S.name = name;
  S.isTest = isTest;
  S.past = [];
  S.future = [];
  rebuild(true);
}
