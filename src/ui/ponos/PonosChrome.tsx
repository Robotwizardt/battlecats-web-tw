import type { ReactNode } from 'react';
import type { SaveData } from '../../game/saveStore';
import { SpriteCut } from './SpriteCut';
import { SpriteNumber } from './SpriteNumber';
import { IMG006, IMG008, type CutRect } from './cuts';

interface TopBarProps {
  titleCut: CutRect;
  subtitle?: string;
  save: SaveData;
  showEnergy?: boolean;
  onUseLeadership?: () => void;
  centerSlot?: ReactNode;
  rightExtra?: ReactNode;
}

/**
 * 1:1 PONOS Official Top Wooden Bar verified directly against TW/JP App Store screenshots (appstore_tw_0.jpg, tw_2.jpg):
 * - Smooth caramel-brown wooden gradient (img008_tw.png cut 0, 55px -> 62px at 720p)
 * - Left: Official wooden title plaque (關卡選擇 / 貓咪基地 / 隊伍編成 / 升級 / 移動至貓咪基地)
 * - Right: ONLY 經驗值 + XP (+) + GIANT GOLD SPRITE DIGITS (zero black web boxes, zero catfood/energy clutter!)
 */
export function PonosTopBar({ titleCut, subtitle, save, centerSlot, rightExtra }: TopBarProps) {
  return (
    <header className="ponos-wood-topbar official-smooth">
      <div className="ponos-wood-title-wrap">
        <SpriteCut cut={titleCut} scale={1.06} />
        {subtitle ? <span className="ponos-wood-subtitle">{subtitle}</span> : null}
      </div>

      {centerSlot ? <div className="ponos-wood-center">{centerSlot}</div> : null}

      <div className="ponos-wood-resources">
        {rightExtra}

        <div className="ponos-official-xp" title="經驗值 XP">
          <span className="xp-zh-lbl">經驗值</span>
          <span className="xp-icon-plus">
            <SpriteCut cut={IMG006.xpIcon} scale={0.86} />
          </span>
          <span className="xp-gold-digits">
            <SpriteNumber value={String(save.xp)} font="moneyBig" scale={0.92} gap={-3} />
          </span>
        </div>
      </div>
    </header>
  );
}

interface BottomBarProps {
  save?: SaveData;
  onBack?: () => void;
  backTitle?: string;
  children?: ReactNode;
  rightSlot?: ReactNode;
}

/**
 * 1:1 PONOS Official Bottom Wooden Bar verified directly against TW/JP App Store screenshots:
 * - Bottom-left: Iconic 96x96 round yellow Back Arrow button overhanging the bottom rim (0x0586d00: x=3, y=540)
 * - Bottom-center: Screen-specific action (e.g. 道具商店 button on World Map / Cat Base)
 * - Bottom-right: ALWAYS 貓罐頭 + Red Can (+) + GIANT GOLD SPRITE DIGITS!
 */
export function PonosBottomBar({ save, onBack, backTitle = '返回', children, rightSlot }: BottomBarProps) {
  return (
    <footer className="ponos-wood-bottombar official-smooth">
      {onBack ? (
        <button type="button" className="ponos-back-btn-bl" onClick={onBack} title={backTitle}>
          <SpriteCut cut={IMG006.backCircle} scale={0.98} />
          <span className="ponos-back-arrow-inner">
            <SpriteCut cut={IMG006.backArrow} scale={0.84} />
          </span>
        </button>
      ) : null}

      <div className="ponos-bottom-inner">{children}</div>

      <div className="ponos-bottom-right">
        {rightSlot}
        {save ? (
          <div className="ponos-official-catfood" title="貓罐頭">
            <SpriteCut cut={IMG006.catfoodLabel} scale={0.94} />
            <span className="cf-can-wrap">
              <SpriteCut cut={IMG006.catfoodCan} scale={0.92} />
              <span className="cf-plus-mini">
                <SpriteCut cut={IMG006.catfoodPlus} scale={0.76} />
              </span>
            </span>
            <span className="cf-gold-digits">
              <SpriteNumber value={String(save.catfood)} font="moneyBig" scale={0.92} gap={-3} />
            </span>
          </div>
        ) : null}
      </div>
    </footer>
  );
}

export { IMG008 };
