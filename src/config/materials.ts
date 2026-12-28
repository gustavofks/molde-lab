import type { Doc, MachineOptions } from '../core/types';

/** Perfil de material: como cortar e até onde o traço pode ser fino. */
export interface MaterialProfile {
  name: string;
  cut: Pick<MachineOptions, 'power' | 'speed' | 'passes'>;
  limits: Pick<Doc, 'minPvc' | 'minCut'>;
}

/** O primeiro é o de fábrica. Potência e velocidade dependem do laser: teste numa sobra. */
export const MATERIALS: Record<string, MaterialProfile> = {
  pvc: { name: 'PVC', cut: { power: 100, speed: 300, passes: 2 }, limits: { minPvc: 1, minCut: 0.5 } },
};
