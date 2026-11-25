import type { ReactNode } from 'react';
import type { SaveData } from '../../game/saveStore';
import { SpriteCut } from './SpriteCut';
import { SpriteNumber } from './SpriteNumber';
import { IMG006, IMG008, type CutRect } from './cuts';

interface TopBarProps {
  titleCut: CutRect;
  titleExtra?: ReactNode;
  subtitle?: string;
  save: SaveData;
  showEnergy?: boolean;
  onUseLeadership?: () => void;
  centerSlot?: ReactNode;
  rightExtra?: ReactNode;
}

/**
 * 1:1 PONOS Official Top Bar verified directly against live Android 13 TW 15.7.0 screenshots:
 * - Smooth brown bar matching img008_tw.png exact vertical gradient so title text blends seamlessly with zero box seam
 * - Right: Authentic warm-tan rounded-left capsule stretching to right edge, with 經驗值 XP over left rim + giant gold digits
 */
export function PonosTopBar({ titleCut, titleExtra, subtitle, save, centerSlot, rightExtra }: TopBarProps) {
  return (
    <header className="ponos-wood-topbar official-smooth real-1to1">
      <div className="ponos-wood-left-group">
        <div className="ponos-wood-title-wrap">
          <SpriteCut cut={titleCut} scale={1.16} />
        </div>
        {subtitle ? <span className="ponos-wood-subtitle crisp">{subtitle}</span> : null}
        {titleExtra ? <div className="ponos-wood-title-extra">{titleExtra}</div> : null}
      </div>

      {centerSlot ? <div className="ponos-wood-center">{centerSlot}</div> : null}

      <div className="ponos-wood-resources">
        {rightExtra}

        <div className="ponos-res-capsule xp" title="經驗值 XP">
          <span className="res-capsule-prefix">
            <span className="xp-zh-lbl">經驗值</span>
            <SpriteCut cut={IMG006.xpIcon} scale={0.82} />
          </span>
          <span className="res-capsule-digits">
            <SpriteNumber value={String(save.xp)} font="moneyBig" scale={0.94} gap={-3} />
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
 * 1:1 PONOS Official Bottom Bar verified directly against live Android 13 TW 15.7.0 screenshots:
 * - Bottom-left: Large round yellow Back Arrow overhanging the top of the bottom bar
 * - Bottom-right: Matching warm-tan rounded-left capsule with red Cat Food Can + 貓罐頭 sitting over its left rim
 */
export function PonosBottomBar({ save, onBack, backTitle = '返回', children, rightSlot }: BottomBarProps) {
  return (
    <footer className="ponos-wood-bottombar official-smooth real-1to1">
      {onBack ? (
        <button type="button" className="ponos-back-btn-bl" onClick={onBack} title={backTitle}>
          <SpriteCut cut={IMG006.backCircle} scale={1.06} />
          <span className="ponos-back-arrow-inner">
            <SpriteCut cut={IMG006.backArrow} scale={0.9} />
          </span>
        </button>
      ) : null}

      <div className="ponos-bottom-inner">{children}</div>

      <div className="ponos-bottom-right">
        {rightSlot}
        {save ? (
          <div className="ponos-res-capsule cf" title="貓罐頭">
            <span className="res-capsule-cf-can">
              <SpriteCut cut={IMG006.catfoodCan} scale={0.88} />
              <span className="cf-plus-mini">
                <SpriteCut cut={IMG006.catfoodPlus} scale={0.76} />
              </span>
              <span className="cf-label-under">
                <SpriteCut cut={IMG006.catfoodLabel} scale={0.84} />
              </span>
            </span>
            <span className="res-capsule-digits">
              <SpriteNumber value={String(save.catfood)} font="moneyBig" scale={0.94} gap={-3} />
            </span>
          </div>
        ) : null}
      </div>
    </footer>
  );
}

export { IMG008 };
