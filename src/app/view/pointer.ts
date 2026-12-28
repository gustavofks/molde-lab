/** Mouse e toque na mesa. */
import { autoBridgeAt, bridgeDistance, dOf, findSeg, type FreeBridge, type Line } from '../../core';
import { S, commit, findSel, hooks, newId, requestCompute, requestDraw, type Sel, type Tool } from '../state';
import { r2, roundTo, toast } from '../util';
import { V, cv, toScreen } from './canvas';
import { addLineAt, select } from './edit';
import { I } from './interaction';
import { setTool, zoomAt } from './viewport';

// ---------- ponteiro ----------
const pointers = new Map<number, { x: number; y: number }>();
let pinch: { d0: number; s0: number; gx: number; gy: number } | null = null;

interface P { sx: number; sy: number; gx: number; gy: number; mx: number; my: number }
function toP(e: PointerEvent | WheelEvent): P {
  const r = cv.getBoundingClientRect();
  const sx = e.clientX - r.left, sy = e.clientY - r.top;
  const gx = (sx - V.ox) / V.scale, gy = (sy - V.oy) / V.scale;
  const ppm = S.g?.ppm ?? 1;
  return { sx, sy, gx, gy, mx: gx / ppm, my: gy / ppm };
}
function hitLine(p: P): Line | null {
  const g = S.g;
  if (!g || S.view !== 'edit') return null;
  const pad = 40 / V.scale;
  if (p.gx < -pad || p.gy < -pad || p.gx > g.W + pad || p.gy > g.H + pad) return null;
  const dp = dOf(g, S.doc.angle, p.gx, p.gy);
  let best: Line | null = null, bd = Infinity;
  for (const l of S.doc.lines) {
    const dist = Math.abs(dp - l.d) * g.ppm * V.scale;
    const tol = Math.max((l.t * g.ppm * V.scale) / 2, 7);
    if (dist <= tol && dist < bd) { bd = dist; best = l; }
  }
  return best;
}
function hitBridge(p: P): FreeBridge | null {
  const g = S.g;
  if (!g || S.view !== 'edit') return null;
  const tolMm = 6 / (g.ppm * V.scale);
  for (let i = S.doc.bridges.length - 1; i >= 0; i--) {
    const b = S.doc.bridges[i];
    if (bridgeDistance(b, p.mx, p.my) <= b.w / 2 + tolMm) return b;
  }
  return null;
}
function hitHandle(p: P): { id: number; end: 1 | 2 } | null {
  if (S.sel?.kind !== 'bridge') return null;
  const b = findSel(S.sel) as FreeBridge | null;
  if (!b) return null;
  for (const end of [1, 2] as const) {
    const [hx, hy] = toScreen(end === 1 ? b.x1 : b.x2, end === 1 ? b.y1 : b.y2);
    if (Math.hypot(p.sx - hx, p.sy - hy) <= 10) return { id: b.id, end };
  }
  return null;
}
/** Shift: trava o ângulo em passos de 15°. */
function constrain(x1: number, y1: number, x2: number, y2: number, on: boolean): [number, number] {
  if (!on) return [x2, y2];
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy);
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
  return [x1 + l * Math.cos(a), y1 + l * Math.sin(a)];
}

function toggleAt(p: P) {
  const g = S.g, r = S.res;
  if (!g || !r) return;
  const b = hitBridge(p);
  if (b) {
    commit();
    S.doc.bridges = S.doc.bridges.filter((x) => x !== b);
    if (S.sel?.kind === 'bridge' && S.sel.id === b.id) select(null);
    requestCompute();
    toast('Filete livre removido');
    return;
  }
  const s = findSeg(g, r, p.gx, p.gy, Math.max(3, Math.round(4 / V.scale)));
  if (s < 0) { toast('Clique num filete (amarelo) ou num trecho de linha sobre o desenho.'); return; }
  commit();
  S.doc.overrides = S.doc.overrides.filter((o) => findSeg(g, r, o.x * g.ppm, o.y * g.ppm, 3) !== s);
  const on = !r.segKeep[s];
  S.doc.overrides.push({ x: r2(p.mx), y: r2(p.my), on });
  toast(on ? 'Filete devolvido' : 'Filete removido');
  requestCompute();
}

cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const r = cv.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), s0: V.scale, gx: (mx - V.ox) / V.scale, gy: (my - V.oy) / V.scale };
    I.drag = null;
    return;
  }
  const g = S.g;
  if (!g) return;
  const p = toP(e);
  const tool: Tool = I.spaceDown || e.button === 1 ? 'pan' : S.tool;
  const pan = (deselect = false) => { I.drag = { type: 'pan', sx: p.sx, sy: p.sy, ox: V.ox, oy: V.oy, moved: false, deselect }; };
  if (tool === 'pan' || S.view !== 'edit') { pan(); cv.style.cursor = 'grabbing'; return; }
  if (tool === 'select') {
    const h = hitHandle(p);
    if (h) { I.drag = { type: 'bend', id: h.id, end: h.end, moved: false }; return; }
    const b = hitBridge(p);
    if (b) {
      select({ kind: 'bridge', id: b.id });
      I.drag = { type: 'bmove', id: b.id, mx0: p.mx, my0: p.my, b0: { ...b }, sx: p.sx, sy: p.sy, moved: false };
      cv.style.cursor = 'grabbing';
      return;
    }
    const l = hitLine(p);
    if (l) {
      select({ kind: 'line', id: l.id });
      I.drag = { type: 'line', id: l.id, dp0: dOf(g, S.doc.angle, p.gx, p.gy), d0: l.d, sx: p.sx, sy: p.sy, moved: false };
      cv.style.cursor = 'grabbing';
      return;
    }
    pan(true);
  } else if (tool === 'line') {
    if (p.gx < 0 || p.gy < 0 || p.gx > g.W || p.gy > g.H) return;
    addLineAt(dOf(g, S.doc.angle, p.gx, p.gy));
  } else if (tool === 'bridge') {
    I.drag = { type: 'bdraw', x1: p.mx, y1: p.my, x2: p.mx, y2: p.my, gx: p.gx, gy: p.gy, sx: p.sx, sy: p.sy, moved: false };
  } else if (tool === 'toggle') toggleAt(p);
});

cv.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const r = cv.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    V.scale = Math.min(80, Math.max(0.02, (pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d0));
    V.ox = mx - pinch.gx * V.scale;
    V.oy = my - pinch.gy * V.scale;
    V.autoFit = false;
    requestDraw();
    return;
  }
  const g = S.g;
  if (!g) return;
  const p = toP(e);
  const step = S.snap ? 0.5 : 0.1;
  if (I.drag) {
    switch (I.drag.type) {
      case 'pan':
        if (Math.hypot(p.sx - I.drag.sx, p.sy - I.drag.sy) > 3) I.drag.moved = true;
        V.ox = I.drag.ox + p.sx - I.drag.sx;
        V.oy = I.drag.oy + p.sy - I.drag.sy;
        V.autoFit = false;
        requestDraw();
        break;
      case 'line': {
        const id = I.drag.id; const l = S.doc.lines.find((x) => x.id === id);
        if (!l) return;
        if (!I.drag.moved && Math.hypot(p.sx - I.drag.sx, p.sy - I.drag.sy) < 3) return;
        if (!I.drag.moved) { commit(); I.drag.moved = true; }
        const nd = r2(roundTo(I.drag.d0 + dOf(g, S.doc.angle, p.gx, p.gy) - I.drag.dp0, step));
        if (nd !== l.d) { l.d = nd; hooks.sel(); requestCompute(); }
        break;
      }
      case 'bmove': {
        const id = I.drag.id; const b = S.doc.bridges.find((x) => x.id === id);
        if (!b) return;
        if (!I.drag.moved && Math.hypot(p.sx - I.drag.sx, p.sy - I.drag.sy) < 3) return;
        if (!I.drag.moved) { commit(); I.drag.moved = true; delete b.auto; }
        const dx = roundTo(p.mx - I.drag.mx0, step), dy = roundTo(p.my - I.drag.my0, step);
        b.x1 = r2(I.drag.b0.x1 + dx); b.x2 = r2(I.drag.b0.x2 + dx);
        b.y1 = r2(I.drag.b0.y1 + dy); b.y2 = r2(I.drag.b0.y2 + dy);
        hooks.sel();
        requestCompute();
        break;
      }
      case 'bend': {
        const id = I.drag.id; const b = S.doc.bridges.find((x) => x.id === id);
        if (!b) return;
        if (!I.drag.moved) { commit(); I.drag.moved = true; delete b.auto; }
        const [ox, oy] = I.drag.end === 1 ? [b.x2, b.y2] : [b.x1, b.y1];
        const [nx, ny] = constrain(ox, oy, p.mx, p.my, e.shiftKey);
        if (I.drag.end === 1) { b.x1 = r2(nx); b.y1 = r2(ny); } else { b.x2 = r2(nx); b.y2 = r2(ny); }
        hooks.sel();
        requestCompute();
        break;
      }
      case 'bdraw': {
        if (Math.hypot(p.sx - I.drag.sx, p.sy - I.drag.sy) > 6) I.drag.moved = true;
        [I.drag.x2, I.drag.y2] = constrain(I.drag.x1, I.drag.y1, p.mx, p.my, e.shiftKey);
        requestDraw();
        break;
      }
    }
    return;
  }
  if (S.tool === 'select' && !I.spaceDown && S.view === 'edit') {
    let h: Sel = null;
    if (hitHandle(p)) h = S.sel;
    else { const b = hitBridge(p); if (b) h = { kind: 'bridge', id: b.id }; else { const l = hitLine(p); if (l) h = { kind: 'line', id: l.id }; } }
    if (h?.kind !== S.hover?.kind || h?.id !== S.hover?.id) { S.hover = h; requestDraw(); }
    cv.style.cursor = h ? 'grab' : 'default';
  }
});

function endPointer(e: PointerEvent) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!I.drag) return;
  const d = I.drag;
  I.drag = null;
  if (d.type === 'pan' && d.deselect && !d.moved && S.sel) select(null);
  if (d.type === 'bdraw' && S.g) {
    const g = S.g;
    let b: FreeBridge | null;
    if (d.moved && Math.hypot(d.x2 - d.x1, d.y2 - d.y1) >= 0.5) {
      b = { id: newId(), x1: r2(d.x1), y1: r2(d.y1), x2: r2(d.x2), y2: r2(d.y2), w: S.doc.thick };
    } else {
      b = autoBridgeAt(g, d.gx, d.gy, S.doc.thick, newId());
      if (!b) toast('Clique em cima de um traço do desenho, ou arraste para desenhar o filete.');
    }
    if (b) {
      commit();
      S.doc.bridges.push(b);
      select({ kind: 'bridge', id: b.id });
      requestCompute();
    } else requestDraw();
  }
  if (d.type !== 'pan' && 'moved' in d && d.moved) hooks.status();
  setTool(S.tool);
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', () => { if (S.hover) { S.hover = null; requestDraw(); } });
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const p = toP(e);
  zoomAt(p.sx, p.sy, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
}, { passive: false });
