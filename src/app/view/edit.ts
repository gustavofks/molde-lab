/** Seleção e edição de linhas e filetes. */
import type { FreeBridge, Line } from '../../core';
import { S, commit, findSel, hooks, newId, requestCompute, requestDraw, type Sel } from '../state';
import { r2, roundTo, toast } from '../util';

export const bridgeInfo = (b: FreeBridge) => {
  const len = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
  const ang = (Math.atan2(-(b.y2 - b.y1), b.x2 - b.x1) * 180) / Math.PI;
  return { len, ang };
};

export function select(sel: Sel) {
  S.sel = sel;
  hooks.sel();
  requestDraw();
}

// ---------- edição ----------
export function deleteSel() {
  const it = findSel(S.sel);
  if (!it || !S.sel) return;
  commit();
  if (S.sel.kind === 'line') S.doc.lines = S.doc.lines.filter((l) => l !== it);
  else S.doc.bridges = S.doc.bridges.filter((b) => b !== it);
  select(null);
  requestCompute();
  toast('Apagado. Ctrl+Z desfaz.');
}
export function duplicateSel() {
  const it = findSel(S.sel);
  if (!it || !S.sel) return;
  commit();
  if (S.sel.kind === 'line') {
    const l = it as Line;
    const n = { id: newId(), d: r2(l.d + Math.max(l.t * 2, 4)), t: l.t };
    S.doc.lines.push(n);
    select({ kind: 'line', id: n.id });
  } else {
    const b = it as FreeBridge;
    const off = Math.max(b.w * 2, 3);
    const n = { ...b, id: newId(), x1: r2(b.x1 + off), x2: r2(b.x2 + off) };
    delete n.auto;
    S.doc.bridges.push(n);
    select({ kind: 'bridge', id: n.id });
  }
  requestCompute();
  toast('Duplicado');
}
export function nudge(dx: number, dy: number) {
  const it = findSel(S.sel);
  if (!it || !S.sel) return;
  commit();
  if (S.sel.kind === 'line') (it as Line).d = r2((it as Line).d + (dy || dx));
  else { const b = it as FreeBridge; delete b.auto; b.x1 = r2(b.x1 + dx); b.x2 = r2(b.x2 + dx); b.y1 = r2(b.y1 + dy); b.y2 = r2(b.y2 + dy); }
  hooks.sel();
  requestCompute();
}
export function addLineAt(d: number) {
  commit();
  const l = { id: newId(), d: r2(roundTo(d, S.snap ? 0.5 : 0.1)), t: S.doc.thick };
  S.doc.lines.push(l);
  select({ kind: 'line', id: l.id });
  requestCompute();
}
