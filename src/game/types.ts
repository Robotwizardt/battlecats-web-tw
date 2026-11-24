export interface UnitForm {
  name: string;
  description: string;
  hp: number | null;
  damage: number | null;
  range: number | null;
  cost: number | null;
  speed: number | null;
  kbs: number | null;
  cooldownFrames: number | null;
  cooldownSeconds: number | null;
  attackInterval: number | null;
  foreswing: number | null;
  targets: string[];
  abilities: string[];
}

export interface Unit {
  id: number;
  name: string;
  rarity: string;
  rarityLabel: string;
  icon: string | null;
  forms: UnitForm[];
}

export interface Enemy {
  id: number;
  name: string;
  hp: number | null;
  damage: number | null;
  range: number | null;
  speed: number | null;
  kbs: number | null;
  money: number | null;
  attackInterval: number | null;
}

export interface AtlasCut {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface Atlas {
  name: string;
  image: string;
  width: number;
  height: number;
  cuts: AtlasCut[];
}

export interface Summary {
  version: string;
  region: string;
  generatedAt: string;
  counts: {
    units: number;
    forms: number;
    enemies: number;
    combos: number;
    dataFiles: number;
    atlases: number;
  };
  rarities: Record<string, { label: string; count: number }>;
}
