import { factoryDoc } from '../config/defaults';
import type { Doc } from './types';

/** Configuração de fábrica (os valores ficam em `src/config`). */
export const defaultDoc = (): Doc => factoryDoc();

/** Campos que, se mudarem, exigem reconstruir a grade. */
export const GRID_KEYS = ['logoMm', 'marginX', 'marginY', 'quality', 'threshold', 'invert', 'crop'] as const;

/** Algum campo da grade mudou (compara por valor: `crop` é objeto). */
export const gridChanged = (a: Partial<Doc>, b: Partial<Doc>) => GRID_KEYS.some((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
