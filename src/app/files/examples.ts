/** Logos de exemplo (a lista fica em `src/config/examples.ts`). */
import { EXAMPLES } from '../../config';
import { setSource } from '../state';
import { $, toGray } from '../util';
import { afterLoad } from './loaded';

/** Escreve o texto numa imagem, como um logo que chegou em PNG. */
function textLogo(t: string) {
  const c = document.createElement('canvas');
  c.width = 2200;
  c.height = 360;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#000';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  let s = 300;
  const fam = 'Oswald,"Arial Narrow","Arial Black",Impact,sans-serif';
  x.font = `700 ${s}px ${fam}`;
  while (x.measureText(t).width > 2100 && s > 40) { s -= 6; x.font = `700 ${s}px ${fam}`; }
  x.fillText(t, 1100, 185);
  return c;
}

/** Preenche a lista do painel. */
export function bindExamples() {
  $('testLogo').replaceChildren(...EXAMPLES.map((e) => new Option(e.label, e.id)));
}

/** Abre um exemplo pelo id; sem id, o primeiro da lista. */
export async function loadExample(id = EXAMPLES[0].id) {
  const ex = EXAMPLES.find((e) => e.id === id);
  if (!ex) throw new Error(`exemplo desconhecido: ${id}`);
  ($('testLogo') as HTMLSelectElement).value = ex.id;
  if (ex.kind === 'text') {
    try { await document.fonts.load('700 300px Oswald'); } catch { /* usa a fonte reserva */ }
    setSource({ kind: 'raster', img: toGray(textLogo(ex.text)) }, ex.name, true);
  } else {
    setSource({ kind: 'vector', fills: ex.fills, stats: { fills: ex.fills.length, strokes: 0, text: 0, images: 0 } }, ex.name, true);
  }
  afterLoad(ex.name, true);
}
