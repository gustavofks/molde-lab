import type { Doc, MachineOptions } from '../core/types';

/** Perfil de laser: o que depende da máquina (escala do S, modo, tamanho da mesa). */
export interface MachineProfile {
  name: string;
  machine: Pick<MachineOptions, 'smax' | 'm4'>;
  /** tamanho da mesa em mm */
  bed: Pick<Doc['sheet'], 'w' | 'h'>;
}

/** O primeiro é o de fábrica. */
export const MACHINES: Record<string, MachineProfile> = {
  grbl11: { name: 'GRBL 1.1 (S 0–1000, 400 × 400)', machine: { smax: 1000, m4: true }, bed: { w: 400, h: 400 } },
  // GRBL 0.9 não tem M4 dinâmico e usa S de 0 a 255
  grbl09: { name: 'GRBL 0.9 (S 0–255, 400 × 400)', machine: { smax: 255, m4: false }, bed: { w: 400, h: 400 } },
};
