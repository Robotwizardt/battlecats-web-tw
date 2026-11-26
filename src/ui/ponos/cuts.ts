/**
 * Exact verified pixel rectangles from PONOS TW 15.7.0 UI atlases.
 * Every rect & atlas dimension comes verbatim from ImageDataLocal / ImageDataServer *.imgcut
 * and was verified against libnative-lib.so DrawCut(0x0341b68).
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
const A7 = { atlas: '/assets/ui/img007_000.png', atlasW: 512, atlasH: 256 };
const A7UI = { atlas: '/assets/ui/img007_tw.png', atlasW: 512, atlasH: 626 };
const A8 = { atlas: '/assets/ui/img008_tw.png', atlasW: 1024, atlasH: 304 };
const A9 = { atlas: '/assets/ui/img009_tw.png', atlasW: 512, atlasH: 690 };
const A9F = { atlas: '/assets/ui/img009_6_tw.png', atlasW: 1024, atlasH: 512 };
const A10 = { atlas: '/assets/ui/img010_tw.png', atlasW: 512, atlasH: 256 };
const A11L = { atlas: '/assets/ui/img011_logo.png', atlasW: 809, atlasH: 479 };
const A11B = { atlas: '/assets/ui/img011_00_chapter_button.png', atlasW: 1010, atlasH: 1024 };
const A11J = { atlas: '/assets/ui/img011_01_chapter_japan.png', atlasW: 1024, atlasH: 512 };
const A11F = { atlas: '/assets/ui/img011_01_chapter_future.png', atlasW: 1024, atlasH: 512 };
const A11S = { atlas: '/assets/ui/img011_01_chapter_space.png', atlasW: 1024, atlasH: 512 };
const A15 = { atlas: '/assets/ui/img015.png', atlasW: 1024, atlasH: 1178 };
const A17 = { atlas: '/assets/ui/img017_tw.png', atlasW: 1024, atlasH: 1024 };
const A19 = { atlas: '/assets/ui/img019_tw.png', atlasW: 1024, atlasH: 1024 };
const A22 = { atlas: '/assets/ui/img022_tw.png', atlasW: 1024, atlasH: 971 };
const A23 = { atlas: '/assets/ui/img023_tw.png', atlasW: 1024, atlasH: 512 };
const A29 = { atlas: '/assets/ui/img029_tw.png', atlasW: 1053, atlasH: 492 };
const A31 = { atlas: '/assets/ui/img031_tw.png', atlasW: 1024, atlasH: 697 };
const A31C = { atlas: '/assets/ui/img031_char_000.png', atlasW: 237, atlasH: 59 };
const A50 = { atlas: '/assets/ui/img050_01.png', atlasW: 898, atlasH: 192 };
const AG1 = { atlas: '/assets/ui/gatya_001.png', atlasW: 1024, atlasH: 512 };

function r(base: { atlas: string; atlasW: number; atlasH: number }, x: number, y: number, w: number, h: number): CutRect {
  return { ...base, x, y, w, h };
}

export const IMG001 = {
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
  emptySlot: r(A2, 113, 514, 110, 85),
  godBg: r(A2, 1, 380, 131, 131),
  godIcon: r(A2, 351, 434, 76, 76),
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
  closeX: r(A6, 341, 172, 84, 60),
  xpIcon: r(A6, 98, 160, 62, 36),
  catfoodCan: r(A6, 163, 160, 55, 42),
  catfoodPlus: r(A6, 221, 159, 27, 26),
  catfoodLabel: r(A6, 1, 171, 76, 25),
  itemShopBtn: r(A6, 1, 207, 247, 48),
  goldBtn: r(A6, 1, 1, 254, 48),
  smallGoldBtn: r(A6, 246, 108, 112, 48),
};

export const IMG006_EXT = {
  proceedBtnFrame: r(A6, 1, 1, 254, 48),
  proceedBtnText: r(A6, 1, 51, 254, 55),
  arrowLeft: r(A6, 251, 158, 62, 97),
};

export const IMG007 = {
  catNormal: r(A7, 1, 1, 254, 254),
  catBlink: r(A7, 420, 2, 90, 22),
  creepyDoorCats: r(A7, 447, 28, 64, 227),
};

export const IMG007_UI = {
  gachaShelfTop: r(A7UI, 1, 59, 119, 69),
  gachaShelfMid: r(A7UI, 1, 130, 119, 50),
  gachaRareHead: r(A7UI, 122, 262, 92, 84),
  gachaNormalHead: r(A7UI, 216, 262, 92, 84),
  rankWoodBar: r(A7UI, 1, 564, 243, 61),
  rankInfoBtn: r(A7UI, 480, 60, 25, 25),
  switchChapterBtn: r(A7UI, 332, 1, 49, 40),
  gamatotoBtn: r(A7UI, 1, 369, 101, 94),
  menuBookBtn: r(A7UI, 1, 273, 101, 94),
  missionBtn: r(A7UI, 410, 332, 101, 94),
  achievedBadge: r(A7UI, 159, 397, 63, 27),
  infoBtn: r(A7UI, 104, 397, 53, 53),
  treasureListBtn: r(A7UI, 122, 59, 187, 65),
  catGuideBtn: r(A7UI, 122, 126, 187, 65),
  enemyGuideBtn: r(A7UI, 122, 193, 187, 65),
  medalBtn: r(A7UI, 324, 512, 187, 65),
  calendarBtn: r(A7UI, 246, 565, 63, 60),
  menuGoldBtn: r(A7UI, 299, 428, 212, 80),
  menuTitleText: r(A7UI, 104, 348, 147, 47),
  helpText: r(A7UI, 383, 1, 128, 39),
  helpBtn: r(A7UI, 1, 509, 153, 53),
};

export const IMG008 = {
  barGrad: r(A8, 231, 43, 19, 55),
  kumikoStrip: r(A8, 2, 3, 477, 44),
  woodRepeat: r(A8, 483, 12, 378, 48),
  titleBase: r(A8, 600, 113, 297, 46),
  titleUpgrade: r(A8, 2, 113, 297, 46),
  titleLineup: r(A8, 2, 161, 297, 46),
  titleTreasures: r(A8, 1, 209, 297, 46),
  titleEnemyGuide: r(A8, 600, 161, 297, 46),
  titleStageSelect: r(A8, 301, 113, 297, 46),
  titleItemShop: r(A8, 300, 209, 297, 46),
  titleMoveBase: r(A8, 1, 257, 297, 46),
};

export const IMG009 = {
  speechBubble: r(A9, 1, 1, 256, 140),
  treasureFestBanner: r(A9, 234, 139, 277, 174),
  fusumaLeft: r(A9F, 1, 1, 458, 510),
  fusumaRight: r(A9F, 459, 1, 458, 510),
};

export const IMG010 = {
  menuBtnFrame: r(A10, 257, 207, 254, 48),
  startBattleText: r(A10, 1, 143, 254, 55),
  powerUpText: r(A10, 1, 200, 254, 55),
  lineupText: r(A10, 1, 86, 254, 55),
  storageIcon: r(A10, 1, 1, 72, 83),
  storageText: r(A10, 75, 1, 68, 27),
};

export const IMG011 = {
  logo: r(A11L, 1, 1, 611, 311),
  ch1Card: r(A11J, 1, 1, 328, 263),
  ch2Card: r(A11J, 331, 1, 328, 263),
  ch3Card: r(A11J, 661, 1, 328, 263),
};

export const IMG011_CHAPTER = {
  eocCard: r(A11B, 1, 1, 328, 263),
  itfCard: r(A11B, 331, 1, 328, 263),
  cotcCard: r(A11B, 661, 1, 328, 263),
  dojoCard: r(A11B, 1, 266, 328, 263),
  legendCard: r(A11B, 331, 266, 328, 263),
  labyrinthCard: r(A11B, 661, 266, 328, 263),
  backCard: r(A11B, 1, 531, 328, 263),
  eventCard: r(A11B, 331, 531, 328, 263),
  eoc1IntroCard: r(A11B, 661, 531, 328, 263),
  mailbox: r(A11B, 98, 796, 111, 100),
  ponosCopy: r(A11B, 211, 796, 144, 19),
  bestTreasureText: r(A11B, 211, 817, 109, 33),
  gameStartText: r(A11B, 467, 796, 254, 55),
  optionsText: r(A11B, 467, 853, 254, 55),
  outbreakCloud: r(A11B, 737, 895, 164, 72),
  akuPortal: r(A11B, 880, 796, 92, 93),
  akuPortalText: r(A11B, 903, 891, 82, 28),
  sagaEocTag: r(A11B, 1, 796, 95, 36),
  sagaItfTag: r(A11B, 1, 834, 95, 36),
  sagaCotcTag: r(A11B, 1, 872, 95, 36),
  yellowBubble: r(A11B, 1, 920, 289, 93),
};

export const IMG011_FUTURE = {
  ch1Card: r(A11F, 1, 1, 328, 263),
  ch2Card: r(A11F, 331, 1, 328, 263),
  ch3Card: r(A11F, 661, 1, 328, 263),
};

export const IMG011_SPACE = {
  ch1Card: r(A11S, 1, 1, 328, 263),
  ch2Card: r(A11S, 331, 1, 328, 263),
  ch3Card: r(A11S, 661, 1, 328, 263),
};

export const IMG017 = {
  baseBg: r(A17, 1, 1, 960, 640),
  treasureNone: r(A17, 1, 643, 113, 75),
  treasureBronze: r(A17, 116, 643, 113, 75),
  treasureSilver: r(A17, 231, 643, 113, 75),
  treasureGold: r(A17, 346, 643, 113, 75),
};

// Exact img019_tw.imgcut cuts 50..64: battle item icons (on/off), selection rings and count plate.
export const IMG019_ITEMS = {
  on: [
    r(A19, 905, 1, 58, 58),
    r(A19, 905, 61, 58, 58),
    r(A19, 905, 121, 58, 58),
    r(A19, 905, 181, 58, 58),
    r(A19, 905, 241, 58, 58),
    r(A19, 905, 301, 58, 58),
  ],
  off: [
    r(A19, 965, 1, 58, 58),
    r(A19, 965, 61, 58, 58),
    r(A19, 965, 121, 58, 58),
    r(A19, 965, 181, 58, 58),
    r(A19, 965, 241, 58, 58),
    r(A19, 965, 301, 58, 58),
  ],
  ringPink: r(A19, 905, 361, 58, 58),
  ringYellow: r(A19, 965, 361, 58, 58),
  countBg: r(A19, 905, 439, 80, 22),
};

export const IMG022 = {
  creamBg: r(A22, 1, 1, 239, 407),
  powerUpBtn: r(A22, 640, 190, 329, 85),
  powerUpText: r(A22, 731, 343, 292, 62),
  buyCharText: r(A22, 731, 279, 292, 62),
  evolveBtn: r(A22, 639, 279, 91, 129),
  evolveText: r(A22, 399, 279, 52, 95),
  unlockCapText: r(A22, 74, 668, 292, 62),
  closeX: r(A22, 441, 1, 68, 68),
  npHeldLabel: r(A22, 514, 164, 123, 35),
};

export const IMG023 = {
  catCardFrame: r(A23, 1, 1, 328, 263),
  techCardFrame: r(A23, 661, 1, 328, 263),
  formSwitchBtn: r(A23, 151, 303, 69, 69),
  rarityEx: r(A23, 2, 378, 328, 60),
  rarityRare: r(A23, 331, 1, 328, 60),
  raritySuper: r(A23, 331, 63, 328, 60),
  rarityUber: r(A23, 331, 125, 328, 60),
  rarityLegend: r(A23, 331, 187, 328, 60),
  rarityAll: r(A23, 497, 394, 328, 60),
  newCharLabel: r(A23, 497, 458, 187, 53),
  maxLevel: r(A23, 222, 303, 58, 35),
};

export const IMG029 = {
  creamBg: r(A29, 97, 1, 120, 309),
  comboBookBtn: r(A29, 280, 1, 278, 52),
  deploySlotsText: r(A29, 876, 294, 147, 36),
  page1Tab: r(A29, 627, 292, 103, 38),
  page2Tab: r(A29, 627, 332, 103, 38),
  charDescText: r(A29, 869, 202, 154, 44),
  slotLocked: r(A29, 1, 77, 94, 74),
  slotForm1: r(A29, 1, 153, 94, 74),
  slotForm2: r(A29, 1, 229, 94, 74),
  slotForm3: r(A29, 1, 305, 94, 74),
  slotForm4: r(A29, 1, 1, 94, 74),
  equippedStamp: r(A29, 569, 241, 55, 38),
  equippableText: r(A29, 627, 372, 164, 33),
  sortArrowsBg: r(A29, 280, 148, 196, 42),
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
  equipSquareBtn: r(A31, 356, 137, 75, 75),
  energyLabel: r(A31, 651, 1, 91, 36),
  energySmallLabel: r(A31, 533, 111, 73, 30),
  clearLabel: r(A31, 426, 214, 64, 29),
  timesLabel: r(A31, 988, 96, 28, 29),
  walkCatFrames: [
    r(A31C, 1, 1, 57, 57),
    r(A31C, 60, 1, 57, 57),
    r(A31C, 119, 1, 57, 57),
  ],
  walkCatShadow: r(A31C, 177, 1, 59, 26),
};

export const IMG050 = {
  normalGacha: r(A50, 1, 1, 297, 46),
  rareGacha: r(A50, 300, 1, 297, 46),
  platinumGacha: r(A50, 599, 49, 297, 46),
  legendGacha: r(A50, 1, 145, 297, 46),
};

export const GATYA001 = {
  shadow: r(AG1, 414, 237, 181, 9),
  body: r(AG1, 321, 1, 274, 234),
  face: r(AG1, 686, 75, 95, 103),
  leftEar: r(AG1, 681, 180, 50, 72),
  rightEar: r(AG1, 733, 180, 48, 73),
};

// Authentic 10 enemy trait icons directly from img015.png (verified via img015.imgcut cuts 219..227, 294)
export const IMG060_TRAITS: { key: string; label: string; cut: CutRect }[] = [
  { key: '红', label: '紅', cut: r(A15, 654, 902, 51, 51) },
  { key: '浮', label: '浮', cut: r(A15, 707, 902, 51, 51) },
  { key: '黑', label: '黑', cut: r(A15, 760, 902, 51, 51) },
  { key: '钢', label: '鋼', cut: r(A15, 813, 902, 51, 51) },
  { key: '天', label: '天', cut: r(A15, 866, 919, 51, 51) },
  { key: '异星', label: '星', cut: r(A15, 919, 902, 51, 51) },
  { key: '僵尸', label: '死', cut: r(A15, 654, 955, 51, 51) },
  { key: '古代', label: '古', cut: r(A15, 707, 955, 51, 51) },
  { key: '恶魔', label: '惡', cut: r(A15, 760, 955, 51, 51) },
  { key: '无', label: '無', cut: r(A15, 813, 955, 51, 51) },
];

// Authentic battle status icons directly from img015.png (verified visually via img015.imgcut cuts 195..198, 289)
export const IMG015_STATUS = {
  weaken: r(A15, 646, 172, 40, 40),
  strengthen: r(A15, 688, 172, 40, 40),
  freeze: r(A15, 740, 214, 40, 40),
  slow: r(A15, 782, 214, 40, 40),
  curse: r(A15, 919, 748, 40, 40),
};
