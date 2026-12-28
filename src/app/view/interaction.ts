import type { FreeBridge } from '../../core';

/** O que o ponteiro está arrastando. */
export type Drag =
  | { type: 'pan'; sx: number; sy: number; ox: number; oy: number; moved: boolean; deselect?: boolean }
  | { type: 'line'; id: number; dp0: number; d0: number; sx: number; sy: number; moved: boolean }
  | { type: 'bmove'; id: number; mx0: number; my0: number; b0: FreeBridge; sx: number; sy: number; moved: boolean }
  | { type: 'bend'; id: number; end: 1 | 2; moved: boolean }
  | { type: 'bdraw'; x1: number; y1: number; x2: number; y2: number; gx: number; gy: number; sx: number; sy: number; moved: boolean };

/** Gesto em andamento: o ponteiro escreve; o desenho e o teclado leem. */
export const I = { drag: null as Drag | null, spaceDown: false };
