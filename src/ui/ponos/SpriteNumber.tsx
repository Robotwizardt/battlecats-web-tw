import { IMG001, type CutRect } from './cuts';
import { SpriteCut } from './SpriteCut';

type FontStyle =
  | 'moneyBig'
  | 'moneyBigGlow'
  | 'moneySmall'
  | 'moneySmallDim'
  | 'workerLevel'
  | 'workerLevelDim'
  | 'castleHp'
  | 'xp';

interface SpriteNumberProps {
  value: string;
  font: FontStyle;
  scale?: number;
  gap?: number;
  className?: string;
}

function getCharCut(ch: string, font: FontStyle): CutRect | null {
  const digit = ch >= '0' && ch <= '9' ? Number(ch) : -1;
  switch (font) {
    case 'moneyBig':
      if (digit >= 0) return IMG001.moneyBig[digit];
      if (ch === '/') return IMG001.moneyBigSlash;
      if (ch === '¢' || ch === '円') return IMG001.moneyBigYen;
      return null;
    case 'moneyBigGlow':
      if (digit >= 0) return IMG001.moneyBigGlow[digit];
      if (ch === '/') return IMG001.moneyBigGlowSlash;
      if (ch === '¢' || ch === '円') return IMG001.moneyBigGlowYen;
      return null;
    case 'moneySmall':
      if (digit >= 0) return IMG001.moneySmall[digit];
      if (ch === '¢' || ch === '円') return IMG001.moneySmallYen;
      return null;
    case 'moneySmallDim':
      if (digit >= 0) return IMG001.moneySmallDim[digit];
      if (ch === '¢' || ch === '円') return IMG001.moneySmallYenDim;
      return null;
    case 'workerLevel':
      if (digit >= 0) return IMG001.workerLevelDigits[digit];
      if (ch === 'L') return IMG001.workerLevelLabel;
      return null;
    case 'workerLevelDim':
      if (digit >= 0) return IMG001.workerLevelDigitsDim[digit];
      if (ch === 'L') return IMG001.workerLevelLabelDim;
      return null;
    case 'castleHp':
      if (digit >= 0) return IMG001.castleHp[digit];
      if (ch === '/') return IMG001.castleHpSlash;
      return null;
    case 'xp':
      if (digit >= 0) return IMG001.xpDigits[digit];
      return null;
  }
}

export function SpriteNumber({ value, font, scale = 1, gap = -2, className }: SpriteNumberProps) {
  const chars = [...value];
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        lineHeight: 0,
        pointerEvents: 'none',
      }}
    >
      {chars.map((ch, idx) => {
        const cut = getCharCut(ch, font);
        if (!cut) return null;
        return (
          <SpriteCut
            key={`${idx}-${ch}`}
            cut={cut}
            scale={scale}
            style={idx > 0 ? { marginLeft: gap * scale } : undefined}
          />
        );
      })}
    </span>
  );
}
