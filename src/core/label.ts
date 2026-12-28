let STACK = new Int32Array(1);

export interface Labels {
  /** número de componentes */
  n: number;
  /** área (pixels) de cada componente */
  areas: number[];
}

/**
 * Rotula componentes 4-conexos dos pixels != 0 de `mask`.
 * Escreve o rótulo em `lab` (-1 onde a máscara é 0).
 */
export function label(mask: Uint8Array, W: number, H: number, lab: Int32Array): Labels {
  const N = W * H;
  lab.fill(-1);
  if (STACK.length < N) STACK = new Int32Array(N);
  const st = STACK;
  const areas: number[] = [];
  let n = 0;
  for (let s = 0; s < N; s++) {
    if (!mask[s] || lab[s] !== -1) continue;
    let sp = 0;
    let a = 0;
    st[sp++] = s;
    lab[s] = n;
    while (sp) {
      const j = st[--sp];
      a++;
      const x = j % W;
      if (x > 0 && mask[j - 1] && lab[j - 1] === -1) { lab[j - 1] = n; st[sp++] = j - 1; }
      if (x < W - 1 && mask[j + 1] && lab[j + 1] === -1) { lab[j + 1] = n; st[sp++] = j + 1; }
      if (j >= W && mask[j - W] && lab[j - W] === -1) { lab[j - W] = n; st[sp++] = j - W; }
      if (j < N - W && mask[j + W] && lab[j + W] === -1) { lab[j + W] = n; st[sp++] = j + W; }
    }
    areas.push(a);
    n++;
  }
  return { n, areas };
}
