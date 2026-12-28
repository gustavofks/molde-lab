import type { Doc } from '../core/types';
import { MACHINES } from './machines';
import { MATERIALS } from './materials';
import { PRESETS } from './styles';

const first = <T>(o: Record<string, T>): T => Object.values(o)[0];

/** Configuração de fábrica: primeiro estilo, primeira máquina e primeiro material, mais as medidas abaixo. */
export function factoryDoc(): Doc {
  const machine = first(MACHINES), material = first(MATERIALS);
  return {
    logoMm: 296, marginX: 33, marginY: 5, quality: 1400, threshold: 128, invert: false, crop: null,
    cornerMm: 0, sliver: 1, fiapo: 0.3,
    angle: 0, distMode: 'count', bands: 3, spacing: 12, thick: 4.4, ensure: true, perLetter: 2,
    mode: 'full',
    ...first(PRESETS).apply,
    lines: [], overrides: [], bridges: [],
    dots: { on: false, d: 1.3, p: 2.5, c: 1.2, e: 2, box: false, stagger: false },
    color: '#FF0000', stroke: 0.1, smooth: true, outline: true,
    machine: { ...material.cut, ...machine.machine, kerf: 0, air: false },
    ...material.limits,
    sheet: { ...machine.bed, gap: 4, margin: 5, rotate: true },
  };
}
