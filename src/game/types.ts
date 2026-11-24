export interface UnitForm {
  name: string;
  description: string;
  icon: string | null;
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
  assetId: number;
  name: string;
  rarity: string;
  rarityLabel: string;
  icon: string | null;
  forms: UnitForm[];
}

export interface Enemy {
  id: number;
  tUnitRow: number;
  name: string;
  hp: number | null;
  damage: number | null;
  range: number | null;
  speed: number | null;
  kbs: number | null;
  money: number | null;
  areaAttack: boolean;
  foreswing: number | null;
  attackInterval: number | null;
  traits: string[];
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

export interface AssetCoverage {
  unitsWithIcon: number;
  totalUnits: number;
  basicCatsReady: number;
  basicCatsTotal: number;
  ch1EnemiesReady: number;
  ch1EnemiesTotal: number;
  coreBgsReady: number;
  coreBgsTotal: number;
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
  coverage?: AssetCoverage;
  rarities: Record<string, { label: string; count: number }>;
}
