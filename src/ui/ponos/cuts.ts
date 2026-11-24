/**
 * Exact verified pixel rectangles from PONOS TW 15.7.0 UI atlases.
 * Every rect comes verbatim from ImageDataLocal / ImageDataServer *.imgcut.
 */
export interface CutRect {
  atlas: string;
  atlasW: number;
  atlasH: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

const A1 = { atlas: '/assets/ui/img001_tw.png', atlasW: 512, atlasH: 336 };
const A2 = { atlas: '/assets/ui/img002_tw.png', atlasW: 588, atlasH: 600 };
const A4 = { atlas: '/assets/ui/img004_tw.png', atlasW: 512, atlasH: 420 };
const A5 = { atlas: '/assets/ui/img005_1.png', atlasW: 512, atlasH: 190 };
const A6 = { atlas: '/assets/ui/img006_tw.png', atlasW: 512, atlasH: 282 };

function r(base: { atlas: string; atlasW: number; atlasH: number }, x: number, y: number, w: number, h: number): CutRect {
  return { ...base, x, y, w, h };
}

export const IMG001 = {
  // Large top-right money digits (0..9, /, 円)
  moneyBig: [
    r(A1, 1, 1, 30, 42),
    r(A1, 33, 1, 30, 42),
    r(A1, 65, 1, 30, 42),
    r(A1, 97, 1, 30, 42),
    r(A1, 129, 1, 30, 42),
    r(A1, 161, 1, 30, 42),
    r(A1, 193, 1, 30, 42),
    r(A1, 225, 1, 30, 42),
    r(A1, 1, 45, 30, 42),
    r(A1, 33, 45, 30, 42),
  ],
  moneyBigSlash: r(A1, 66, 45, 29, 42),
  moneyBigYen: r(A1, 102, 45, 30, 42),

  // Glowing large money digits (wallet full!)
  moneyBigGlow: [
    r(A1, 257, 1, 30, 42),
    r(A1, 289, 1, 30, 42),
    r(A1, 321, 1, 30, 42),
    r(A1, 353, 1, 30, 42),
    r(A1, 385, 1, 30, 42),
    r(A1, 417, 1, 30, 42),
    r(A1, 449, 1, 30, 42),
    r(A1, 481, 1, 30, 42),
    r(A1, 232, 45, 30, 42),
    r(A1, 264, 45, 30, 42),
  ],
  moneyBigGlowSlash: r(A1, 297, 45, 29, 42),
  moneyBigGlowYen: r(A1, 333, 45, 30, 42),

  // Worker Cat LEVEL label + digits (ON & OFF)
  workerLevelLabel: r(A1, 1, 89, 68, 27),
  workerLevelDigits: [
    r(A1, 75, 89, 18, 27),
    r(A1, 95, 89, 18, 27),
    r(A1, 115, 89, 18, 27),
    r(A1, 135, 89, 18, 27),
    r(A1, 155, 89, 18, 27),
    r(A1, 175, 89, 18, 27),
    r(A1, 195, 89, 18, 27),
    r(A1, 215, 89, 18, 27),
    r(A1, 235, 89, 18, 27),
    r(A1, 1, 118, 18, 27),
  ],
  workerLevelLabelDim: r(A1, 21, 118, 68, 27),
  workerLevelDigitsDim: [
    r(A1, 95, 118, 18, 27),
    r(A1, 115, 118, 18, 27),
    r(A1, 135, 118, 18, 27),
    r(A1, 155, 118, 18, 27),
    r(A1, 175, 118, 18, 27),
    r(A1, 195, 118, 18, 27),
    r(A1, 215, 118, 18, 27),
    r(A1, 235, 118, 18, 27),
    r(A1, 1, 147, 18, 27),
    r(A1, 21, 147, 18, 27),
  ],

  // Small price digits (slot cost & worker upgrade cost, ON & OFF)
  moneySmall: [
    r(A1, 41, 148, 18, 26),
    r(A1, 61, 148, 18, 26),
    r(A1, 81, 148, 18, 26),
    r(A1, 101, 148, 18, 26),
    r(A1, 121, 148, 18, 26),
    r(A1, 141, 148, 18, 26),
    r(A1, 161, 148, 18, 26),
    r(A1, 181, 148, 18, 26),
    r(A1, 201, 148, 18, 26),
    r(A1, 221, 148, 18, 26),
  ],
  moneySmallYen: r(A1, 1, 176, 22, 26),
  moneySmallDim: [
    r(A1, 25, 176, 18, 26),
    r(A1, 45, 176, 18, 26),
    r(A1, 65, 176, 18, 26),
    r(A1, 85, 176, 18, 26),
    r(A1, 105, 176, 18, 26),
    r(A1, 125, 176, 18, 26),
    r(A1, 145, 176, 18, 26),
    r(A1, 165, 176, 18, 26),
    r(A1, 185, 176, 18, 26),
    r(A1, 205, 176, 18, 26),
  ],
  moneySmallYenDim: r(A1, 241, 148, 22, 26),
  moneySmallMax: r(A1, 449, 45, 62, 26),

  // Castle HP small white digits (0..9, /)
  castleHp: [
    r(A1, 255, 89, 14, 18),
    r(A1, 271, 89, 14, 18),
    r(A1, 287, 89, 14, 18),
    r(A1, 303, 89, 14, 18),
    r(A1, 319, 89, 14, 18),
    r(A1, 335, 89, 14, 18),
    r(A1, 351, 89, 14, 18),
    r(A1, 367, 89, 14, 18),
    r(A1, 383, 89, 14, 18),
    r(A1, 399, 89, 14, 18),
  ],
  castleHpSlash: r(A1, 398, 208, 18, 18),

  // XP / Catfood tall digits (0..9)
  xpDigits: [
    r(A1, 1, 204, 24, 46),
    r(A1, 27, 204, 24, 46),
    r(A1, 53, 204, 24, 46),
    r(A1, 79, 204, 24, 46),
    r(A1, 105, 204, 24, 46),
    r(A1, 131, 204, 24, 46),
    r(A1, 157, 204, 24, 46),
    r(A1, 183, 204, 24, 46),
    r(A1, 209, 204, 24, 46),
    r(A1, 235, 204, 24, 46),
  ],
};

export const IMG002 = {
  optionsBtn: r(A2, 519, 256, 58, 58),
  workerOff: r(A2, 393, 1, 194, 121),
  workerOn: r(A2, 1, 1, 194, 121),
  workerBlink: r(A2, 197, 1, 194, 121),
  cannonOff: r(A2, 393, 124, 194, 130),
  cannonBlink: r(A2, 197, 124, 194, 130),
  cannonFont: r(A2, 185, 260, 125, 55),
  cannonFontBlink: r(A2, 312, 260, 125, 55),
  // 10%..100% rising slices (bottom to top)
  cannonGaugeSteps: [
    r(A2, 1, 242, 194, 12),
    r(A2, 1, 230, 194, 12),
    r(A2, 1, 218, 194, 12),
    r(A2, 1, 206, 194, 12),
    r(A2, 1, 194, 194, 12),
    r(A2, 1, 182, 194, 12),
    r(A2, 1, 170, 194, 12),
    r(A2, 1, 158, 194, 12),
    r(A2, 1, 146, 194, 12),
    r(A2, 1, 124, 194, 22),
  ],
  speedUpItem: r(A2, 519, 316, 58, 58),
  item2: r(A2, 519, 376, 58, 58),
  item3: r(A2, 519, 436, 58, 58),
  item4: r(A2, 519, 498, 58, 58),
  comboRibbonMid: r(A2, 399, 533, 21, 65),
  comboRibbonRight: r(A2, 420, 533, 14, 65),
  backToMenuFont: r(A2, 185, 317, 254, 55),
};

export const IMG004 = {
  victoryBanner: r(A4, 1, 1, 478, 109),
  xpLabel: r(A4, 412, 112, 99, 40),
  getLabel: r(A4, 397, 154, 114, 36),
  defeatBanner: r(A4, 1, 112, 304, 108),
};

export const IMG005 = {
  closeBtn: r(A5, 449, 1, 62, 62),
  okLabel: r(A5, 1, 68, 86, 51),
};

export const IMG006 = {
  backCircle: r(A6, 257, 1, 95, 95),
  backArrow: r(A6, 427, 172, 84, 60),
  xpIcon: r(A6, 98, 160, 62, 36),
};

const A7 = { atlas: '/assets/ui/img007_000.png', atlasW: 512, atlasH: 256 };
const A10 = { atlas: '/assets/ui/img010_tw.png', atlasW: 512, atlasH: 256 };
const A11L = { atlas: '/assets/ui/img011_logo.png', atlasW: 809, atlasH: 479 };
const A11J = { atlas: '/assets/ui/img011_01_chapter_japan.png', atlasW: 1024, atlasH: 512 };
const A17 = { atlas: '/assets/ui/img017_tw.png', atlasW: 1024, atlasH: 1024 };
const A31 = { atlas: '/assets/ui/img031_tw.png', atlasW: 1024, atlasH: 697 };
const A31C = { atlas: '/assets/ui/img031_char_000.png', atlasW: 237, atlasH: 59 };

export const IMG007 = {
  catNormal: r(A7, 1, 1, 254, 254),
  catBlink: r(A7, 420, 2, 90, 22),
};

export const IMG010 = {
  menuBtnFrame: r(A10, 257, 207, 254, 48),
  startBattleText: r(A10, 1, 143, 254, 55),
  powerUpText: r(A10, 1, 200, 254, 55),
  lineupText: r(A10, 1, 86, 254, 55),
  storageIcon: r(A10, 1, 1, 72, 83),
};

export const IMG011 = {
  logo: r(A11L, 1, 1, 611, 311),
  ch1Card: r(A11J, 1, 1, 328, 263),
  ch2Card: r(A11J, 331, 1, 328, 263),
  ch3Card: r(A11J, 661, 1, 328, 263),
};

export const IMG017 = {
  baseBg: r(A17, 1, 1, 960, 640),
  treasureNone: r(A17, 1, 643, 113, 75),
  treasureBronze: r(A17, 116, 643, 113, 75),
  treasureSilver: r(A17, 231, 643, 113, 75),
  treasureGold: r(A17, 346, 643, 113, 75),
};

export const IMG031 = {
  cityWindow: r(A31, 307, 1, 243, 81),
  clearedFlag: r(A31, 492, 186, 41, 41),
  targetPin: r(A31, 976, 47, 47, 47),
  treasureBronze: r(A31, 307, 137, 47, 47),
  treasureSilver: r(A31, 307, 186, 47, 47),
  treasureGold: r(A31, 484, 137, 47, 47),
  attackBtnFrame: r(A31, 1, 1, 304, 74),
  attackBtnText: r(A31, 552, 47, 231, 62),
  walkCatFrames: [
    r(A31C, 1, 1, 57, 57),
    r(A31C, 60, 1, 57, 57),
    r(A31C, 119, 1, 57, 57),
  ],
  walkCatShadow: r(A31C, 177, 1, 59, 26),
};

export const IMG006_EXT = {
  proceedBtnFrame: r(A6, 1, 1, 254, 48),
  proceedBtnText: r(A6, 1, 51, 254, 55),
  arrowLeft: r(A6, 251, 158, 62, 97),
};

const A22 = { atlas: '/assets/ui/img022_tw.png', atlasW: 1024, atlasH: 971 };
const A29 = { atlas: '/assets/ui/img029_tw.png', atlasW: 1053, atlasH: 492 };
const A50 = { atlas: '/assets/ui/img050_01.png', atlasW: 898, atlasH: 192 };
const A60T = { atlas: '/assets/ui/img060_03.png', atlasW: 585, atlasH: 129 };

export const IMG022 = {
  powerUpBtn: r(A22, 640, 190, 329, 85),
  powerUpText: r(A22, 731, 343, 292, 62),
  evolveBtn: r(A22, 639, 279, 91, 129),
  evolveText: r(A22, 399, 279, 52, 95),
};

export const IMG029 = {
  deploySlotsText: r(A29, 876, 294, 147, 36),
};

export const IMG050 = {
  normalGacha: r(A50, 1, 1, 297, 46),
  rareGacha: r(A50, 300, 1, 297, 46),
  platinumGacha: r(A50, 599, 49, 297, 46),
  legendGacha: r(A50, 1, 145, 297, 46),
};

export const IMG060_TRAITS: { key: string; label: string; cut: CutRect }[] = [
  { key: '红', label: '紅', cut: r(A60T, 458, 2, 30, 30) },
  { key: '浮', label: '浮', cut: r(A60T, 490, 2, 30, 30) },
  { key: '黑', label: '黑', cut: r(A60T, 458, 34, 30, 30) },
  { key: '钢', label: '鋼', cut: r(A60T, 490, 34, 30, 30) },
  { key: '天', label: '天', cut: r(A60T, 458, 66, 30, 30) },
  { key: '异星', label: '異星', cut: r(A60T, 490, 66, 30, 30) },
  { key: '僵尸', label: '殭屍', cut: r(A60T, 458, 98, 30, 30) },
  { key: '古代', label: '古代', cut: r(A60T, 490, 98, 30, 30) },
];

const A11F = { atlas: '/assets/ui/img011_01_chapter_future.png', atlasW: 1024, atlasH: 512 };
export const IMG011_FUTURE = {
  ch1Card: r(A11F, 1, 1, 328, 263),
  ch2Card: r(A11F, 331, 1, 328, 263),
  ch3Card: r(A11F, 661, 1, 328, 263),
};

const A11S = { atlas: '/assets/ui/img011_01_chapter_space.png', atlasW: 1024, atlasH: 512 };
export const IMG011_SPACE = {
  ch1Card: r(A11S, 1, 1, 328, 263),
  ch2Card: r(A11S, 331, 1, 328, 263),
  ch3Card: r(A11S, 661, 1, 328, 263),
};
