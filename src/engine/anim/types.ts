export interface AnimCut {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

export interface MaModelPart {
  parent: number;
  unitId: number;
  imgcut: number;
  zDepth: number;
  posX: number;
  posY: number;
  pivX: number;
  pivY: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  opacity: number;
  glow: number;
  name?: string;
}

export interface MaModel {
  parts: MaModelPart[];
  scaleUnit: number;
  angleUnit: number;
  opacityUnit: number;
  baseX?: number;
  baseY?: number;
}

/** [frame, value, easeMode, easePower] */
export type MaKeyframe = [number, number, number, number];

export interface MaTrack {
  partId: number;
  modId: number;
  loop: number;
  minVal: number;
  maxVal: number;
  keyframes: MaKeyframe[];
}

export interface MaAnim {
  id: string;
  label: string;
  duration: number;
  tracks: MaTrack[];
}

export interface AnimBundle {
  key: string;
  image: string;
  cuts: AnimCut[];
  model: MaModel;
  anims: Record<string, MaAnim>;
}

export interface LoadedAnimBundle {
  bundle: AnimBundle;
  image: HTMLImageElement;
}

/** 2D affine matrix: [a, b, c, d, tx, ty] matching Canvas2D setTransform/transform */
export type Mat2D = [number, number, number, number, number, number];

export interface EvaluatedPart {
  index: number;
  imgcut: number;
  zDepth: number;
  pivX: number;
  pivY: number;
  worldOpacity: number;
  glow: number;
  matrix: Mat2D;
}

export interface AnimCatalogEntry {
  key: string;
  kind: 'cat' | 'enemy';
  id: number;
  assetId: number;
  formIndex?: number;
  formLetter?: string;
  name: string;
  bundleUrl: string;
  anims: string[];
}
