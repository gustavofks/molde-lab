import type { VectorFill } from '../core/vector';
import moldeLab from '../examples/molde-lab.vec.json';

/** Logo de exemplo. O primeiro da lista abre junto com o programa. Nada de marca de terceiros. */
export type Example =
  | { id: string; name: string; label: string; kind: 'vector'; fills: VectorFill[] }
  | { id: string; name: string; label: string; kind: 'text'; text: string };

export const EXAMPLES: Example[] = [
  { id: 'molde-lab', name: 'MOLDE LAB', label: 'Molde Lab (vetor)', kind: 'vector', fills: moldeLab.fills },
  { id: 'padaria', name: 'Padaria Boa Praça', label: 'Padaria Boa Praça (imagem)', kind: 'text', text: 'PADARIA BOA PRAÇA' },
];
