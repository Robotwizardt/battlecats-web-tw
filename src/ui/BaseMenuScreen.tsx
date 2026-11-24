import { useEffect, useState } from 'react';
import { getClaimableMissionCount } from '../game/missions';
import { getFeatureUnlocks, getNextProgressionGoal, type ProgressionGoal } from '../game/progression';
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
  onOpenTreasures: () => void;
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
  onQuickGoalAction: (target: ProgressionGoal['targetScreen']) => void;
  onToggleSandbox: () => void;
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
  onOpenTreasures,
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
  onQuickGoalAction,
  onToggleSandbox,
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
  const unlocks = getFeatureUnlocks(save);
  const goal = getNextProgressionGoal(save);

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

      {/* R16: Authentic Step-by-Step Progression Goal Banner */}
      <div className="bc-goal-banner">
        <span className="goal-step">階段 {goal.stepNumber}</span>
        <div className="goal-text">
          <b>{goal.title}</b>
          <span>{goal.detail} · 🎁 {goal.rewardHint}</span>
        </div>
        <button type="button" className="bc-goal-go-btn" onClick={() => onQuickGoalAction(goal.targetScreen)}>
          {goal.actionLabel} →
        </button>
        <button
          type="button"
          className={`bc-mode-pill ${save.sandboxMode ? 'sandbox' : 'story'}`}
          onClick={onToggleSandbox}
          title="切換「原版開荒養成」與「沙盒自由測試」模式"
        >
          {save.sandboxMode ? '🧪 沙盒模式 ON' : '🌱 原版開荒模式'}
        </button>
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

          <button
            type="button"
            className={`bc-img10-btn gacha ${!unlocks.gacha ? 'feature-locked' : ''}`}
            disabled={!unlocks.gacha}
            title={unlocks.gacha ? '前往貓咪轉蛋機' : '通關世界篇第1章第5關（蒙古）解鎖轉蛋機，或切換沙盒模式'}
            onClick={onOpenGacha}
          >
            <SpriteCut cut={IMG050.rareGacha} scale={1.18} />
            <span className="bc-gacha-pill-mini">
              {unlocks.gacha ? `🥫 ${save.catfood} · 🎟 ${save.rareTickets}` : '🔒 通關世界1第5關解鎖'}
            </span>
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
            <button type="button" className="bc-mini-dev treasure" onClick={onOpenTreasures}>
              🏆 寶物
            </button>
            <button
              type="button"
              className="bc-mini-dev sol"
              disabled={!unlocks.sol}
              title={unlocks.sol ? '傳奇 / 真傳奇 / 零傳奇' : '通關世界1第7關（日本）解鎖'}
              onClick={onOpenSol}
            >
              📜 傳奇{!unlocks.sol ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev ev"
              disabled={!unlocks.events}
              title={unlocks.events ? '狂亂 / 大狂亂 / 經驗值關卡' : '通關世界1第7關（日本）解鎖'}
              onClick={onOpenEvents}
            >
              🔥 狂亂/XP{!unlocks.events ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev aku"
              disabled={!unlocks.aku}
              title={unlocks.aku ? '魔界篇 49 關' : '通關世界篇第3章月球解鎖'}
              onClick={onOpenAku}
            >
              😈 魔界{!unlocks.aku ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev tower"
              disabled={!unlocks.tower}
              title={unlocks.tower ? '全部 12 座官方高塔 (260F)' : '通關世界篇第3章月球解鎖'}
              onClick={onOpenTower}
            >
              🗼 12塔{!unlocks.tower ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev archive"
              disabled={!unlocks.allstages}
              title={unlocks.allstages ? 'TW 15.7.0 全 6,429 關檔案館' : '通關世界1第7關（日本）解鎖'}
              onClick={onOpenAllStages}
            >
              🌍 全關卡{!unlocks.allstages ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev shrine"
              disabled={!unlocks.missions}
              title={unlocks.missions ? '貓薄荷任務與神社' : '通關世界1第1關解鎖'}
              onClick={onOpenMissions}
            >
              ⛩️ 任務/神社{claimableMissions > 0 ? ` (${claimableMissions})` : !unlocks.missions ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev dojo"
              disabled={!unlocks.dojo}
              title={unlocks.dojo ? '貓咪道場限時積分賽' : '通關世界1第7關（日本）解鎖'}
              onClick={onOpenDojo}
            >
              🥋 道場{!unlocks.dojo ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev cf"
              disabled={!unlocks.catfruit}
              title={unlocks.catfruit ? '貓薄荷進化關卡' : '通關世界篇第3章月球解鎖'}
              onClick={onOpenCatfruit}
            >
              🌿 貓薄荷{!unlocks.catfruit ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev rank"
              disabled={!unlocks.userrank}
              title={unlocks.userrank ? '使用者等級獎勵' : '通關世界1第7關（日本）解鎖'}
              onClick={onOpenUserRank}
            >
              👑 等級 {userRank}{!unlocks.userrank ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev ototo"
              disabled={!unlocks.ototo}
              title={unlocks.ototo ? '貓咪開發隊 8 種貓咪砲' : '通關世界1第10關解鎖'}
              onClick={onOpenOtoto}
            >
              🔧 開發隊{!unlocks.ototo ? '🔒' : ''}
            </button>
            <button
              type="button"
              className="bc-mini-dev gama"
              disabled={!unlocks.gamatoto}
              title={unlocks.gamatoto ? '加碼多多探險隊' : '通關世界1第10關解鎖'}
              onClick={onOpenGamatoto}
            >
              🧭 探險隊{!unlocks.gamatoto ? '🔒' : ''}
            </button>
            <button type="button" className="bc-mini-dev guide" onClick={onOpenGuide}>
              📖 圖鑑
            </button>
            <button type="button" className="bc-mini-dev" onClick={onOpenDev}>
              Dev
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
