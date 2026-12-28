/** Imagem em tons de cinza (0 = preto, 255 = branco), uma amostra por pixel. */
export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Linha de alça: faixa paralela que atravessa a placa inteira.
 * `d` é a posição em mm ao longo da normal, medida a partir do centro da placa.
 * `t` é a espessura (largura do filete) em mm.
 */
export interface Line {
  id: number;
  d: number;
  t: number;
}

/** Filete livre: retângulo em qualquer lugar e ângulo. Coordenadas em mm a partir do canto superior esquerdo da placa. */
export interface FreeBridge {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** largura em mm */
  w: number;
  /** criado pelo modo "por letra" (Redistribuir refaz); some ao ser editado à mão */
  auto?: boolean;
}

/** Liga ou desliga o trecho de linha (filete) que passa pelo ponto (mm). */
export interface Override {
  x: number;
  y: number;
  on: boolean;
}

export interface DotsOptions {
  on: boolean;
  /** diâmetro (mm) */
  d: number;
  /** passo entre centros (mm) */
  p: number;
  /** folga até o desenho (mm) */
  c: number;
  /** folga até a borda da placa (mm) */
  e: number;
  /** true: área retangular livre em volta do logo; false: contorna o desenho */
  box: boolean;
  /** linhas alternadas (colmeia) */
  stagger: boolean;
}

export interface MachineOptions {
  /** potência em % do S máximo */
  power: number;
  /** velocidade de corte em mm/min */
  speed: number;
  passes: number;
  /** valor de S que corresponde a 100% ($30 do GRBL) */
  smax: number;
  /** M4 (potência dinâmica) em vez de M3 */
  m4: boolean;
  /** largura do corte do laser (mm): o caminho anda meio kerf para dentro do furo; 0 desliga */
  kerf?: number;
  /** liga o ar (M8) durante o corte */
  air?: boolean;
}

export type DistMode = 'count' | 'spacing' | 'letter';
export type BridgeMode = 'full' | 'needed';

export interface GridOptions {
  logoMm: number;
  marginX: number;
  marginY: number;
  /** largura do logo em pixels de trabalho */
  quality: number;
  /** 0..255: abaixo disso é preto (corte) */
  threshold: number;
  invert: boolean;
  /** só esta parte do arquivo (frações 0..1 da extensão da origem); null = arquivo inteiro */
  crop?: Box | null;
}

export interface LineOptions {
  angle: number;
  distMode: DistMode;
  bands: number;
  spacing: number;
  thick: number;
  ensure: boolean;
}

export interface Doc extends GridOptions, LineOptions {
  /** filetes por letra no modo "letter" (1 a 3) */
  perLetter: number;
  cornerMm: number;
  /** remove pedaços de corte menores que isso (mm²); 0 desliga */
  sliver: number;
  /** remove fiapos de corte mais estreitos que isso (mm), viram PVC; 0 desliga */
  fiapo: number;
  mode: BridgeMode;
  lines: Line[];
  overrides: Override[];
  bridges: FreeBridge[];
  dots: DotsOptions;
  color: string;
  stroke: number;
  smooth: boolean;
  outline: boolean;
  machine: MachineOptions;
  /** chapa (mesa do laser) para montar várias placas */
  sheet: { w: number; h: number; gap: number; margin: number; rotate: boolean };
  /** aviso de PVC mais estreito que isso (mm); 0 desliga */
  minPvc: number;
  /** aviso de corte mais estreito que isso (mm); 0 desliga */
  minCut: number;
}
