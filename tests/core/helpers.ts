import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { defaultDoc, type Doc, type GrayImage } from '../../src/core';

/** Imagem branca com formas pretas desenhadas por funções (x, y) => preto? */
export function paint(w: number, h: number, ...shapes: ((x: number, y: number) => boolean)[]): GrayImage {
  const data = new Uint8Array(w * h).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (shapes.some((s) => s(x + 0.5, y + 0.5))) data[y * w + x] = 0;
  return { width: w, height: h, data };
}

export const ring = (cx: number, cy: number, r1: number, r2: number) => (x: number, y: number) => {
  const d = Math.hypot(x - cx, y - cy);
  return d >= r1 && d <= r2;
};

export const rect = (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

export function doc(over: Partial<Doc> = {}): Doc {
  return { ...defaultDoc(), ...over };
}

export function loadPng(path: string): GrayImage {
  const png = PNG.sync.read(readFileSync(path));
  const data = new Uint8Array(png.width * png.height);
  for (let i = 0; i < data.length; i++) {
    const o = i * 4, a = png.data[o + 3] / 255;
    const g = (png.data[o] * 299 + png.data[o + 1] * 587 + png.data[o + 2] * 114) / 1000;
    data[i] = Math.round(255 - (255 - g) * a);
  }
  return { width: png.width, height: png.height, data };
}

export function idGen() {
  let n = 1;
  return () => n++;
}
