/**
 * Arquivo de projeto (.corta.json): o logo de origem + tudo que foi ajustado.
 * A imagem vai como PNG em data URL (codificar/decodificar PNG é da interface; aqui só a estrutura).
 */
import { defaultDoc } from './doc';
import type { Source } from './grid';
import type { Doc } from './types';
import type { VectorFill } from './vector';

export const PROJECT_FORMAT = 'corta-svg';
export const PROJECT_VERSION = 1;

export type ProjectSource =
  | { tipo: 'vetor'; fills: VectorFill[] }
  | { tipo: 'imagem'; png: string };

export interface ProjectFile {
  formato: typeof PROJECT_FORMAT;
  versao: number;
  nome: string;
  salvo: string;
  doc: Doc;
  fonte: ProjectSource;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function makeProject(name: string, doc: Doc, src: Source, pngDataUrl?: string): ProjectFile {
  let fonte: ProjectSource;
  if (src.kind === 'vector') {
    fonte = { tipo: 'vetor', fills: src.fills.map((f) => ({ evenOdd: f.evenOdd, lum: Math.round(f.lum), rings: f.rings.map((p) => p.map((q) => ({ x: r3(q.x), y: r3(q.y) }))) })) };
  } else {
    if (!pngDataUrl) throw new Error('imagem sem PNG');
    fonte = { tipo: 'imagem', png: pngDataUrl };
  }
  return { formato: PROJECT_FORMAT, versao: PROJECT_VERSION, nome: name, salvo: new Date().toISOString(), doc: JSON.parse(JSON.stringify(doc)), fonte };
}

/** Completa um doc salvo com os campos que versões novas acrescentaram. */
export function upgradeDoc(d: Partial<Doc>): Doc {
  const base = defaultDoc();
  const out = { ...base, ...d } as Doc;
  out.dots = { ...base.dots, ...(d.dots ?? {}) };
  out.machine = { ...base.machine, ...(d.machine ?? {}) };
  out.sheet = { ...base.sheet, ...(d.sheet ?? {}) };
  out.lines = Array.isArray(d.lines) ? d.lines : [];
  out.bridges = Array.isArray(d.bridges) ? d.bridges : [];
  out.overrides = Array.isArray(d.overrides) ? d.overrides : [];
  return out;
}

/** Lê e valida o JSON. Lança erro com mensagem em português se não for um projeto. */
export function parseProject(text: string): ProjectFile {
  let j: unknown;
  try { j = JSON.parse(text); } catch { throw new Error('O arquivo não é um projeto do Molde Lab (JSON inválido).'); }
  const p = j as Partial<ProjectFile>;
  if (!p || p.formato !== PROJECT_FORMAT || !p.doc || !p.fonte) throw new Error('O arquivo não é um projeto do Molde Lab.');
  if ((p.versao ?? 0) > PROJECT_VERSION) throw new Error('Projeto salvo numa versão mais nova do Molde Lab.');
  const f = p.fonte as ProjectSource;
  if (f.tipo === 'vetor' ? !Array.isArray(f.fills) : f.tipo === 'imagem' ? typeof f.png !== 'string' || !f.png.startsWith('data:image/png') : true) {
    throw new Error('Projeto sem o logo de origem.');
  }
  return { ...(p as ProjectFile), nome: String(p.nome ?? 'projeto'), doc: upgradeDoc(p.doc) };
}

/** Só as configurações (sem linhas, filetes e ajustes do desenho), para guardar como padrão. */
export function settingsOf(doc: Doc): Partial<Doc> {
  const { lines: _l, bridges: _b, overrides: _o, crop: _c, ...rest } = JSON.parse(JSON.stringify(doc)) as Doc;
  void _l; void _b; void _o; void _c;
  return rest;
}

/** Maior id usado (para continuar numerando linhas e filetes sem repetir). */
export function maxId(doc: Doc): number {
  return Math.max(0, ...doc.lines.map((l) => l.id), ...doc.bridges.map((b) => b.id));
}
