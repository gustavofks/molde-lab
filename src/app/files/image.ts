/** Leitura de imagens. */
import type { GrayImage } from '../../core';

export function loadImageUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('imagem'));
    img.src = url;
  });
}

export function grayToPng(img: GrayImage): string {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const x = c.getContext('2d')!;
  const id = x.createImageData(img.width, img.height);
  for (let i = 0, o = 0; i < img.data.length; i++, o += 4) { id.data[o] = id.data[o + 1] = id.data[o + 2] = img.data[i]; id.data[o + 3] = 255; }
  x.putImageData(id, 0, 0);
  return c.toDataURL('image/png');
}
