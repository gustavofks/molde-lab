/** Projeto salvo (.corta.json). */
import { makeProject, parseProject, type GrayImage, type ProjectFile, type Source } from '../../core';
import { S, openProject } from '../state';
import { toGray, toast } from '../util';
import { saveText } from './download';
import { grayToPng, loadImageUrl } from './image';
import { afterLoad } from './loaded';

const projectBase = () => (S.name || 'logo').replace(/\.(corta\.json|json|pdf|ai|png|jpe?g|svg|webp|bmp|gif)$/i, '').replace(/[^\w\- ]+/g, '').trim() || 'logo';

// PNG da imagem de origem fica guardado (codificar a cada salvamento automático seria caro)
const pngCache = new WeakMap<GrayImage, string>();
const pngOf = (img: GrayImage) => { let u = pngCache.get(img); if (!u) { u = grayToPng(img); pngCache.set(img, u); } return u; };
export const currentProject = () => makeProject(S.name, S.doc, S.src!, S.src!.kind === 'raster' ? pngOf(S.src!.img) : undefined);

export function saveProject() {
  if (!S.src) return;
  const p = currentProject();
  saveText(projectBase() + '.corta.json', JSON.stringify(p), 'application/json');
  toast('Projeto salvo: abra de novo com “Abrir”');
}

/** Logo de origem de um projeto salvo. */
export async function projectSource(p: ProjectFile): Promise<Source> {
  if (p.fonte.tipo === 'vetor') return { kind: 'vector', fills: p.fonte.fills, stats: { fills: p.fonte.fills.length, strokes: 0, text: 0, images: 0 } };
  const img = await loadImageUrl(p.fonte.png);
  return { kind: 'raster', img: toGray(img, Math.max(img.naturalWidth, img.naturalHeight)) };
}

export async function loadProject(f: File) {
  try {
    const p = parseProject(await f.text());
    openProject(await projectSource(p), p.nome, p.doc);
    afterLoad(p.nome);
    toast(`Projeto aberto: ${p.nome}`);
  } catch (err) {
    toast((err as Error).message || 'Não consegui abrir esse projeto.');
  }
}
