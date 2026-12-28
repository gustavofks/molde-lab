/** Canvas da mesa, posição da vista e cores do tema (compartilhados pelos módulos de `view/`). */
import { S } from '../state';
import { $ } from '../util';

/** Cores dos materiais (iguais nos dois temas: é a "foto" da placa). */
export const COL = {
  plate: [243, 244, 240], hole: [38, 43, 49], bridge: [240, 165, 20], loose: [226, 64, 48],
  ghost: [70, 88, 116], surface: [234, 232, 226], silicone: [28, 92, 196], thin: [214, 36, 159],
} as const;
export const rgb = (c: readonly number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;

export const cv = $<HTMLCanvasElement>('cv');
export const ctx = cv.getContext('2d')!;
export const work = $('work');
export const V = { scale: 1, ox: 0, oy: 0, autoFit: true, dpr: 1, cw: 0, ch: 0 };
export let css = { desk: '#dce1e5', grid: 'rgba(0,0,0,.06)', gridStrong: 'rgba(0,0,0,.12)', accent: '#2260d8', muted: '#5d6873', mono: 'monospace' };

export function readCss() {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  css = {
    desk: v('--desk'), grid: v('--grid'), gridStrong: v('--grid-strong'),
    accent: v('--accent'), muted: v('--muted'), mono: v('--f-mono') || 'monospace',
  };
}

/** mm da placa → pixel de tela */
export const toScreen = (xm: number, ym: number): [number, number] => [V.ox + xm * S.g!.ppm * V.scale, V.oy + ym * S.g!.ppm * V.scale];
