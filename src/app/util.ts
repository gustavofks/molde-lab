export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const $in = (id: string) => document.getElementById(id) as HTMLInputElement;

/** Número com vírgula decimal. */
export const fmt = (v: number, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',');

export const roundTo = (v: number, step: number) => Math.round(v / step) * step;
export const r2 = (v: number) => Math.round(v * 100) / 100;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2800);
}

/** Converte qualquer coisa desenhável num GrayImage com fundo branco (lado maior ≤ maxSide). */
export function toGray(drawable: CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }, maxSide = 3000) {
  const iw = drawable.naturalWidth || (drawable.width as number) || 1000;
  const ih = drawable.naturalHeight || (drawable.height as number) || 1000;
  const k = Math.max(0.05, Math.min(4, maxSide / Math.max(iw, ih)));
  const w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = 'high';
  x.drawImage(drawable, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0, o = 0; i < data.length; i++, o += 4) data[i] = (d[o] * 299 + d[o + 1] * 587 + d[o + 2] * 114) / 1000;
  return { width: w, height: h, data };
}
