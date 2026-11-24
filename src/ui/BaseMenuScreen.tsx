import { useEffect, useState } from 'react';
import { getClaimableMissionCount } from '../game/missions';
import { computeUserRank, getMaxEnergy, getTreasureSummary, isStageUnlocked, type SaveData } from '../game/saveStore';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { IMG006, IMG007, IMG010, IMG011, IMG011_FUTURE, IMG011_SPACE, IMG050 } from './ponos/cuts';

interface Props {
  save: SaveData;
  chapterIdx: number;
  onSelectChapter: (idx: number) => void;
  onEnterMap: () => void;
  onOpenLineup: () => void;
  onOpenUpgrade: () => void;
  onOpenGacha: () => void;
  onOpenCatfruit: () => void;
  onOpenSol: () => void;
  onOpenEvents: () => void;
  onOpenAku: () => void;
  onOpenTower: () => void;
  onOpenAllStages: () => void;
  onOpenMissions: () => void;
  onOpenDojo: () => void;
  onOpenUserRank: () => void;
  onOpenOtoto: () => void;
  onOpenGamatoto: () => void;
  onOpenGuide: () => void;
  onUseLeadership: () => void;
  onOpenDev: () => void;
  onBackTitle: () => void;
}

const CAT_QUOTES = [
  '喵！點「戰鬥開始」前往世界地圖侵略各國吧！',
  '前排 1–5 格放基本五隻貓就能發動「貓咪軍團」聯組喔！',
  '等級升到 Lv.10 會自動進化成二階，Lv.20 解鎖三階！',
  '收集世界篇的最高級寶物，全體貓咪都會變強喵！',
  '戰鬥中可以用 1-0 快捷鍵出兵、Q 升錢包、Space 發射貓咪砲！',
];

const CHAPTER_CARDS = [IMG011.ch1Card, IMG011.ch2Card, IMG011.ch3Card, IMG011_FUTURE.ch1Card, IMG011_FUTURE.ch2Card, IMG011_FUTURE.ch3Card, IMG011_SPACE.ch1Card, IMG011_SPACE.ch2Card, IMG011_SPACE.ch3Card];

export function BaseMenuScreen({
  save,
  chapterIdx,
  onSelectChapter,
  onEnterMap,
  onOpenLineup,
  onOpenUpgrade,
  onOpenGacha,
  onOpenCatfruit,
  onOpenSol,
  onOpenEvents,
  onOpenAku,
  onOpenTower,
  onOpenAllStages,
  onOpenMissions,
  onOpenDojo,
  onOpenUserRank,
  onOpenOtoto,
  onOpenGamatoto,
  onOpenGuide,
  onUseLeadership,
  onOpenDev,
  onBackTitle,
}: Props) {
  const [blinking, setBlinking] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(0);

  // Authentic blinking base cat animation (img007_000 eye blink cut)
  useEffect(() => {
    const id = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 160);
    }, 3400);
    return () => window.clearInterval(id);
  }, []);

  const treas = getTreasureSummary(save);
  const clearedCount = Object.keys(save.clearedStages).length;
  const userRank = computeUserRank(save);
  const maxEnergy = getMaxEnergy(save);
  const claimableMissions = getClaimableMissionCount(save);

  return (
    <div className="bc-base-root">
      <img src="/assets/ui/img013_tw.png" alt="" className="bc-base-bg" draggable={false} />
      <div className="bc-base-vignette" />

      {/* Top Resource Bar with official XP sprite icon & digits */}
      <div className="bc-base-topbar">
        <button type="button" className="bc-back-circle" onClick={onBackTitle} title="返回標題">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">貓咪基地 · {chapterIdx < 3 ? `世界篇 第${chapterIdx + 1}章` : chapterIdx < 6 ? `未來篇 第${chapterIdx - 2}章` : `宇宙篇 第${chapterIdx - 5}章`}</div>

        <div className="bc-energy-pill">
          <span>⚡ {save.energy}/{maxEnergy}</span>
          <button
            type="button"
            className="bc-flag-btn"
            disabled={!save.sandboxMode && save.leadership < 1}
            onClick={onUseLeadership}
            title="使用首領旗回復統率力"
          >
            🚩 {save.leadership}
          </button>
        </div>

        <div className="bc-base-xp-box">
          <SpriteCut cut={IMG006.xpIcon} scale={0.85} />
          <SpriteNumber value={String(save.xp)} font="xp" scale={0.68} gap={-2} />
        </div>
      </div>

      <div className="bc-base-body">
        {/* Left: Authentic img010_tw Menu Buttons */}
        <div className="bc-base-menu-col">
          <button type="button" className="bc-img10-btn primary" onClick={onEnterMap}>
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.38} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.startBattleText} scale={1.15} />
            </span>
          </button>

          <button type="button" className="bc-img10-btn" onClick={onOpenLineup}>
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.38} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.lineupText} scale={1.15} />
            </span>
          </button>

          <button type="button" className="bc-img10-btn" onClick={onOpenUpgrade}>
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.38} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.powerUpText} scale={1.15} />
            </span>
          </button>

          <button type="button" className="bc-img10-btn gacha" onClick={onOpenGacha}>
            <SpriteCut cut={IMG050.rareGacha} scale={1.18} />
            <span className="bc-gacha-pill-mini">🥫 {save.catfood} · 🎟 {save.rareTickets}</span>
          </button>

          <div className="bc-base-chapter-row">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((idx) => {
              const unlocked = isStageUnlocked(save, idx + 1, 0);
              const label = idx < 3 ? `世界${idx + 1}` : idx < 6 ? `未來${idx - 2}` : `宇宙${idx - 5}`;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!unlocked}
                  className={`bc-chapter-thumb ${chapterIdx === idx ? 'selected' : ''}`}
                  onClick={() => onSelectChapter(idx)}
                  title={unlocked ? `切換至${label}章` : '通關前置章節月球或開啟沙盒模式解鎖'}
                >
                  <SpriteCut cut={CHAPTER_CARDS[idx]} scale={0.22} />
                  <span>{label}{!unlocked ? ' 🔒' : ''}</span>
                </button>
              );
            })}
          </div>

          <div className="bc-base-sub-row">
            <span>通關 {clearedCount} 關 · 寶物 {treas.pct}% (金{treas.goldCount} 銀{treas.silverCount} 銅{treas.bronzeCount})</span>
            <button type="button" className="bc-mini-dev sol" onClick={onOpenSol}>
              📜 傳奇
            </button>
            <button type="button" className="bc-mini-dev ev" onClick={onOpenEvents}>
              🔥 狂亂/XP
            </button>
            <button type="button" className="bc-mini-dev aku" onClick={onOpenAku}>
              😈 魔界
            </button>
            <button type="button" className="bc-mini-dev tower" onClick={onOpenTower}>
              🗼 12塔
            </button>
            <button type="button" className="bc-mini-dev archive" onClick={onOpenAllStages}>
              🌍 全關卡
            </button>
            <button type="button" className="bc-mini-dev shrine" onClick={onOpenMissions}>
              ⛩️ 任務/神社{claimableMissions > 0 ? ` (${claimableMissions})` : ''}
            </button>
            <button type="button" className="bc-mini-dev dojo" onClick={onOpenDojo}>
              🥋 道場
            </button>
            <button type="button" className="bc-mini-dev cf" onClick={onOpenCatfruit}>
              🌿 貓薄荷
            </button>
            <button type="button" className="bc-mini-dev rank" onClick={onOpenUserRank}>
              👑 等級 {userRank}
            </button>
            <button type="button" className="bc-mini-dev ototo" onClick={onOpenOtoto}>
              🔧 開發隊
            </button>
            <button type="button" className="bc-mini-dev gama" onClick={onOpenGamatoto}>
              🧭 探險隊
            </button>
            <button type="button" className="bc-mini-dev guide" onClick={onOpenGuide}>
              📖 圖鑑
            </button>
            <button type="button" className="bc-mini-dev" onClick={onOpenDev}>
              圖鑑 / Dev
            </button>
          </div>
        </div>

        {/* Right: Authentic img007_000 Blinking Cat Base Mascot & Speech Bubble */}
        <div
          className="bc-base-mascot-col"
          onClick={() => setQuoteIdx((i) => (i + 1) % CAT_QUOTES.length)}
          title="點貓咪切換台詞"
        >
          <div className="bc-speech-bubble">{CAT_QUOTES[quoteIdx]}</div>
          <div className="bc-mascot-sprite">
            <SpriteCut cut={IMG007.catNormal} scale={1.35} />
            {blinking ? (
              <span className="bc-mascot-blink">
                <SpriteCut cut={IMG007.catBlink} scale={1.35} />
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
