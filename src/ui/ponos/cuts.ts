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
