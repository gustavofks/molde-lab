import type { Doc } from '../core/types';

/** Estilo pronto: aparece como botão no painel, na ordem desta lista. */
export interface Preset {
  name: string;
  hint: string;
  /** miniatura: conteúdo SVG numa área de 100 × 22 */
  icon: string;
  apply: Partial<Doc>;
}

export const PRESETS: Record<string, Preset> = {
  estencil: {
    name: 'Estêncil', hint: '2 cortes · filete 4,4',
    icon: '<rect width="100" height="6"/><rect y="8.5" width="100" height="5"/><rect y="16" width="100" height="6"/>',
    apply: { distMode: 'count', bands: 3, thick: 4.4, mode: 'full', angle: 0, ensure: true },
  },
  faixas: {
    name: 'Faixas', hint: '5 faixas · filete 2,8',
    icon: '<rect width="100" height="3.4"/><rect y="6" width="100" height="3.4"/><rect y="12" width="100" height="3.4"/><rect y="18" width="100" height="3.4"/>',
    apply: { distMode: 'count', bands: 5, thick: 2.8, mode: 'full', angle: 0, ensure: true },
  },
  finas: {
    name: 'Faixas finas', hint: '8 faixas · filete 2,6',
    icon: [0, 3, 6, 9, 12, 15, 18, 20.6].map((y) => `<rect y="${y}" width="100" height="1.4"/>`).join(''),
    apply: { distMode: 'count', bands: 8, thick: 2.6, mode: 'full', angle: 0, ensure: true },
  },
  letra: {
    name: 'Por letra', hint: '2 por letra · filete 3',
    icon: [6, 30, 54, 78].map((x, i) => `<rect x="${x}" width="16" height="${i % 2 ? 7 : 9}"/><rect x="${x}" y="${i % 2 ? 10 : 12}" width="16" height="${i % 2 ? 4 : 3}"/><rect x="${x}" y="${i % 2 ? 17 : 18}" width="16" height="${i % 2 ? 5 : 4}"/>`).join(''),
    apply: { distMode: 'letter', perLetter: 2, thick: 3, angle: 0 },
  },
  minimo: {
    name: 'Mínimo', hint: 'só onde precisa',
    icon: '<rect width="100" height="22" opacity=".9"/><rect x="18" y="9" width="6" height="4" fill="var(--field)"/><rect x="62" y="9" width="6" height="4" fill="var(--field)"/>',
    apply: { distMode: 'spacing', spacing: 12, thick: 2, mode: 'needed', angle: 0, ensure: true },
  },
};
