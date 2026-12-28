// SVG → vetor: o navegador resolve estilo (classes CSS), transformações e unidades;
// a geometria é lida pelo núcleo (parsePathD/shapeToD).
import { shapeToD, svgShapesToVector, type SvgShape, type VectorSource } from '../core';

const SKIP = 'defs, clipPath, mask, symbol, marker, pattern, linearGradient, radialGradient, filter';

/** Tira tudo que poderia executar código ou buscar algo de fora antes de pôr o SVG na página. */
function sanitize(root: Element, stats: VectorSource['stats']) {
  root.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video').forEach((e) => e.remove());
  root.querySelectorAll('image').forEach((e) => { if (!e.closest(SKIP)) stats.images++; e.remove(); });
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const v = a.value.trim().toLowerCase();
      if (a.name.toLowerCase().startsWith('on') || ((a.name === 'href' || a.name === 'xlink:href') && !v.startsWith('#'))) el.removeAttribute(a.name);
    }
  }
  // @import e url() externos no CSS do SVG
  root.querySelectorAll('style').forEach((s) => { s.textContent = (s.textContent ?? '').replace(/@import[^;]*;?/gi, '').replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, 'none'); });
}

/** Troca cada <use> por uma cópia do elemento apontado (com o deslocamento e a transformação do <use>). */
function inlineUses(root: Element) {
  for (let depth = 0; depth < 6; depth++) {
    const uses = [...root.querySelectorAll('use')];
    if (!uses.length) return;
    for (const u of uses) {
      const href = u.getAttribute('href') ?? u.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '';
      const id = href.startsWith('#') ? href.slice(1) : '';
      const target = id ? root.ownerDocument.getElementById(id) ?? [...root.querySelectorAll('[id]')].find((e) => e.id === id) : null;
      const g = root.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
      const tr = [u.getAttribute('transform') ?? '', `translate(${+(u.getAttribute('x') ?? 0) || 0} ${+(u.getAttribute('y') ?? 0) || 0})`].join(' ').trim();
      g.setAttribute('transform', tr);
      for (const a of ['class', 'style', 'fill', 'fill-rule', 'opacity', 'fill-opacity']) { const v = u.getAttribute(a); if (v !== null) g.setAttribute(a, v); }
      if (target && !target.contains(u)) {
        const c = target.cloneNode(true) as Element;
        c.removeAttribute('id');
        if (c.tagName.toLowerCase() === 'symbol') { while (c.firstChild) g.append(c.firstChild); } else g.append(c);
      }
      u.replaceWith(g);
    }
  }
}

function lumOf(fill: string): number {
  const m = fill.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (m) return 0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3];
  return 0; // degradê/padrão: conta como cor escura (vira corte)
}

function hidden(el: Element, stop: Element) {
  for (let e: Element | null = el; e && e !== stop.parentElement; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || +cs.opacity === 0) return true;
  }
  return getComputedStyle(el).visibility === 'hidden';
}

/** Lê o SVG como vetor. `why` explica quando não dá (e o app usa a imagem). */
export function svgToVector(text: string): { v?: VectorSource; why?: string } {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const src = doc.documentElement;
  if (doc.querySelector('parsererror') || src.tagName.toLowerCase() !== 'svg') return { why: 'SVG inválido' };
  const stats = { fills: 0, strokes: 0, text: 0, images: 0 };
  sanitize(src, stats);
  inlineUses(src);
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-30000px;top:0;width:2000px;height:2000px;overflow:hidden;pointer-events:none;contain:strict';
  const svg = document.importNode(src, true) as unknown as SVGSVGElement;
  host.append(svg);
  document.body.append(host);
  try {
    let root = svg.getScreenCTM();
    if (!root || Math.abs(root.a * root.d - root.b * root.c) < 1e-12) {
      svg.setAttribute('width', '1000'); svg.setAttribute('height', '1000');
      root = svg.getScreenCTM();
    }
    if (!root) return { why: 'SVG sem tamanho' };
    const inv = DOMMatrix.fromMatrix(root).inverse();
    const shapes: SvgShape[] = [];
    for (const el of svg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, text')) {
      if (el.closest(SKIP) || hidden(el, svg)) continue;
      const cs = getComputedStyle(el);
      const tag = el.tagName.toLowerCase();
      const op = +cs.opacity * +(cs.fillOpacity || 1);
      if (tag === 'text') { if ((el.textContent ?? '').trim() && cs.fill !== 'none' && op > 0) stats.text++; continue; }
      if (cs.fill === 'none' || op === 0) {
        if (cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0) stats.strokes++;
        continue;
      }
      const ge = el as SVGGraphicsElement;
      let d = '';
      if (tag === 'path') d = el.getAttribute('d') ?? '';
      else if (tag === 'rect') { const r = el as SVGRectElement; d = shapeToD('rect', { x: r.x.baseVal.value, y: r.y.baseVal.value, width: r.width.baseVal.value, height: r.height.baseVal.value, rx: el.hasAttribute('rx') ? r.rx.baseVal.value : undefined, ry: el.hasAttribute('ry') ? r.ry.baseVal.value : undefined }); }
      else if (tag === 'circle') { const c = el as SVGCircleElement; d = shapeToD('circle', { cx: c.cx.baseVal.value, cy: c.cy.baseVal.value, r: c.r.baseVal.value }); }
      else if (tag === 'ellipse') { const c = el as SVGEllipseElement; d = shapeToD('ellipse', { cx: c.cx.baseVal.value, cy: c.cy.baseVal.value, rx: c.rx.baseVal.value, ry: c.ry.baseVal.value }); }
      else d = shapeToD(tag, { points: el.getAttribute('points') ?? '' });
      if (!d.trim()) continue;
      const ctm = ge.getScreenCTM();
      if (!ctm) continue;
      const m = inv.multiply(DOMMatrix.fromMatrix(ctm));
      shapes.push({ d, m: [m.a, m.b, m.c, m.d, m.e, m.f], evenOdd: cs.fillRule === 'evenodd', lum: lumOf(cs.fill) });
    }
    let v: VectorSource;
    try { v = svgShapesToVector(shapes, stats); } catch { return { why: 'caminho do SVG com erro' }; }
    const why = v.stats.text ? 'tem texto que não virou curva' : v.stats.images ? 'tem imagem dentro' : v.stats.strokes ? 'tem contorno só de traço (sem preenchimento)' : !v.fills.length ? 'não tem desenho vetorial' : '';
    return why ? { why } : { v };
  } finally {
    host.remove();
  }
}
