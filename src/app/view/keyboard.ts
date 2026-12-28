/** Atalhos de teclado da mesa. */
import { S, redo, requestDraw, undo, type Tool } from '../state';
import { $, toast } from '../util';
import { V, cv } from './canvas';
import { deleteSel, duplicateSel, nudge, select } from './edit';
import { I } from './interaction';
import { fit, setTool, zoomAt } from './viewport';

// ---------- teclado ----------
document.addEventListener('keydown', (e) => {
  const tag = ((e.target as HTMLElement).tagName || '').toLowerCase();
  if (e.key === 'Escape') {
    if (I.drag?.type === 'bdraw') { I.drag = null; requestDraw(); return; }
    if (S.sel) select(null);
    return;
  }
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  if (!$('exportModal').hidden || !$('sheetModal').hidden || !$('cropModal').hidden) return;
  const k = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey ? redo() : undo()) toast(e.shiftKey ? 'Refeito' : 'Desfeito'); return; }
  if (mod && k === 'y') { e.preventDefault(); if (redo()) toast('Refeito'); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicateSel(); return; }
  if (mod || e.altKey) return;
  if (k === ' ') { if (!I.spaceDown) { I.spaceDown = true; cv.style.cursor = 'grab'; } e.preventDefault(); return; }
  const tools: Record<string, Tool> = { v: 'select', l: 'line', b: 'bridge', f: 'toggle', h: 'pan' };
  if (tools[k]) { setTool(tools[k]); return; }
  if (k === '0') { V.autoFit = true; fit(); return; }
  if (k === '+' || k === '=') { zoomAt(V.cw / 2, V.ch / 2, 1.25); return; }
  if (k === '-') { zoomAt(V.cw / 2, V.ch / 2, 0.8); return; }
  if ((k === 'delete' || k === 'backspace') && S.sel) { e.preventDefault(); deleteSel(); return; }
  if (k.startsWith('arrow') && S.sel) {
    e.preventDefault();
    const st = e.shiftKey ? 5 : 0.5;
    const dx = k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0;
    const dy = k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0;
    if (S.sel.kind === 'line') nudge(0, dx || dy);
    else nudge(dx, dy);
  }
});
document.addEventListener('keyup', (e) => { if (e.key === ' ') { I.spaceDown = false; setTool(S.tool); } });
