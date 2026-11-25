import { useEffect, useState } from 'react';
import { getClaimableMissionCount } from '../game/missions';
import { getFeatureUnlocks, getNextProgressionGoal, type ProgressionGoal } from '../game/progression';
import { computeUserRank, type SaveData } from '../game/saveStore';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006, IMG007, IMG007_UI, IMG008, IMG009, IMG010 } from './ponos/cuts';

interface Props {
  save: SaveData;
  chapterIdx: number;
  onEnterMap: () => void;
  onOpenLineup: () => void;
  onOpenUpgrade: () => void;
  onOpenStorage: () => void;
  onOpenGacha: (initialPool?: 'normal' | 'rare') => void;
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
  onBackChapters: () => void;
}

const CAT_QUOTES = [
  '喵！點「戰鬥開始!!」前往世界地圖侵略各國吧！',
  '把基本貓排在隊伍前排 1–5 格就能發動「貓咪聯組」喔！',
  '升到 Lv.10 自動進化二階，集齊世界篇金寶可讓全體攻血大增！',
  '戰鬥中按 1–0 快捷鍵出兵、Q 升級錢包、Space 發射貓咪砲！',
  '噓…聽說多拉幾次右邊的和室拉門會有奇怪的東西喔喵…',
];

/**
 * 1:1 PONOS Official Cat Base Screen matching Miraheze Cat_Base_Menu + libnative-lib.so (0x0640ec4..0x0646cb8):
 * - Top Wooden Bar: 貓咪基地 (left) + 經驗值 XP [GOLD DIGITS] (right)
 * - Left Screen Top-to-Bottom:
 *     1) [⇄ 切換篇章] + [使用者等級 wood bar] + [📅 行事曆]
 *     2) 3 Giant Yellow Buttons: 戰鬥開始!! / 升級 / 隊伍編成
 *     3) Official 3 Square Icons RIGHT BELOW 隊伍編成: 選單 / 加碼多多 / 任務 (+ 達成)
 * - Right Screen:
 *     - Upper-right: Official Green (i) Info button
 *     - Center-right: Official Dark-Teal Speech Bubble (img009 cut 2) + Giant Blinking White Cat (img007_000)
 *     - Bottom-center-right above bottom bar: White Fridge 儲藏庫 + Horizontal Wooden Gacha Pedestal (貓咪轉蛋 + 稀有轉蛋)
 * - Bottom Wooden Bar: Bottom-left Round Yellow Back Arrow + Center 道具商店 + Bottom-right 貓罐頭 [GOLD DIGITS]
 * - Official "選單" Popup contains authentic img007_tw wide buttons: 貓咪圖鑑 / 敵人圖鑑 / 寶物清單 / 開發隊 / 12高塔 / 全6,429關
 */
export function BaseMenuScreen({
  save,
  onEnterMap,
  onOpenLineup,
  onOpenUpgrade,
  onOpenStorage,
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
  onOpenDev,
  onBackChapters,
}: Props) {
  const [blinking, setBlinking] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(-1);
  const [doorOpen, setDoorOpen] = useState(false);
  const [doorPulls, setDoorPulls] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 160);
    }, 3400);
    return () => window.clearInterval(id);
  }, []);

  const userRank = computeUserRank(save);
  const claimableMissions = getClaimableMissionCount(save);
  const unlocks = getFeatureUnlocks(save);
  const goal = getNextProgressionGoal(save);
  const storageCount = save.storage.length + save.blueOrbStorage.length;

  const handlePullFusuma = () => {
    setDoorPulls((n) => n + 1);
    setDoorOpen(true);
    window.setTimeout(() => setDoorOpen(false), 680);
  };

  return (
    <div className="ponos-base-root">
      {/* 1:1 Authentic Green Karakusa Fusuma Sliding Doors (img009_6_tw.png) */}
      <div className="ponos-fusuma-backdrop">
        <div className="ponos-fusuma-dark-gap">
          <SpriteCut cut={IMG007.creepyDoorCats} scale={2.45} />
        </div>
        <div className="ponos-fusuma-door left">
          <SpriteCut cut={IMG009.fusumaLeft} scale={1.4} />
        </div>
        <button
          type="button"
          className={`ponos-fusuma-door right ${doorOpen ? 'ajar' : ''}`}
          onClick={handlePullFusuma}
          title={doorPulls > 0 ? `拉開和室拉門（已拉 ${doorPulls} 次）` : '拉開看看門後有什麼…'}
        >
          <SpriteCut cut={IMG009.fusumaRight} scale={1.4} />
        </button>
      </div>

      {/* Top Official Smooth Wood Bar (Left: 貓咪基地, Right: 經驗值 XP) */}
      <PonosTopBar titleCut={IMG008.titleBase} save={save} />

      {/* Pixel-Exact Official Cat Base Stage */}
      <div className="ponos-base-exact-layer">
        {/* LEFT TOP ROW: [⇄ Move Base] + [Wooden User Rank Bar] + [Cat Calendar] */}
        <div className="base-abs-ur-strip official-left">
          <button
            type="button"
            className="base-switch-chapter-btn"
            onClick={onBackChapters}
            title="切換篇章 / 移動至其他貓咪基地"
          >
            <SpriteCut cut={IMG007_UI.switchChapterBtn} scale={1.06} />
          </button>

          <button
            type="button"
            className={`base-wood-rank-btn ${!unlocks.userrank ? 'locked' : ''}`}
            disabled={!unlocks.userrank}
            onClick={onOpenUserRank}
            title={unlocks.userrank ? '查看使用者等級獎勵' : '通關世界1第7關解鎖使用者等級'}
          >
            <SpriteCut cut={IMG007_UI.rankWoodBar} scale={0.92} />
            <span className="rank-bar-lbl">使用者等級</span>
            <span className="rank-bar-num">{userRank}</span>
            <span className="rank-bar-info">
              <SpriteCut cut={IMG007_UI.rankInfoBtn} scale={0.86} />
            </span>
          </button>

          <button
            type="button"
            className="base-calendar-btn"
            onClick={() => (unlocks.events ? onOpenEvents() : setMenuOpen(true))}
            title="活動日程 / 活動關卡"
          >
            <SpriteCut cut={IMG007_UI.calendarBtn} scale={0.92} />
          </button>
        </div>

        {/* UPPER-RIGHT: Official Green (i) Info Button */}
        <button
          type="button"
          className="base-abs-info-circle"
          onClick={() => setMenuOpen(true)}
          title="活動公告 / 基地選單"
        >
          <SpriteCut cut={IMG007_UI.infoBtn} scale={1.06} />
        </button>

        {/* LEFT MAIN STACK: 3 Giant Yellow Buttons + Official 選單 / 加碼多多 / 任務 Square Buttons Right Below */}
        <div className="base-abs-left-buttons official-stack">
          <button type="button" className="bc-img10-btn primary" onClick={onEnterMap}>
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.62} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.startBattleText} scale={1.3} />
            </span>
          </button>

          <button type="button" className="bc-img10-btn" onClick={onOpenUpgrade}>
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.62} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.powerUpText} scale={1.3} />
            </span>
          </button>

          <button type="button" className="bc-img10-btn" onClick={onOpenLineup}>
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.62} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.lineupText} scale={1.3} />
            </span>
          </button>

          {/* Official 3 Square Icons directly underneath 隊伍編成 (Miraheze Cat_Base_Menu: Menu / GAMATOTO / Missions) */}
          <div className="base-left-three-icons">
            <button
              type="button"
              className="base-sq-icon-btn"
              onClick={() => setMenuOpen(true)}
              title="選單（寶物清單 / 貓咪圖鑑 / 敵人圖鑑 / 開發隊 / 12高塔 / 全6,429關）"
            >
              <SpriteCut cut={IMG007_UI.menuBookBtn} scale={0.9} />
            </button>

            <button
              type="button"
              className={`base-sq-icon-btn ${!unlocks.gamatoto ? 'locked' : ''}`}
              disabled={!unlocks.gamatoto}
              onClick={onOpenGamatoto}
              title={unlocks.gamatoto ? '加碼多多探險隊' : '通關世界1第10關解鎖'}
            >
              <SpriteCut cut={IMG007_UI.gamatotoBtn} scale={0.9} />
            </button>

            <button
              type="button"
              className={`base-sq-icon-btn ${!unlocks.missions ? 'locked' : ''}`}
              disabled={!unlocks.missions}
              onClick={onOpenMissions}
              title={unlocks.missions ? '貓薄荷任務與貓咪神社' : '通關世界1第1關解鎖任務'}
            >
              <SpriteCut cut={IMG007_UI.missionBtn} scale={0.9} />
              {claimableMissions > 0 ? (
                <span className="ponos-dock-achieved">
                  <SpriteCut cut={IMG007_UI.achievedBadge} scale={0.86} />
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* CENTER-RIGHT: Official Dark-Teal Speech Bubble (img009 cut 2) + Giant Blinking White Cat (img007_000) */}
        <div
          className="base-abs-teal-bubble official-pos"
          onClick={() => setQuoteIdx((i) => (i >= CAT_QUOTES.length - 1 ? -1 : i + 1))}
          title="點擊切換貓咪提示"
        >
          <SpriteCut cut={IMG009.speechBubble} scale={1.72} />
          <div className="ponos-teal-bubble-content">
            {quoteIdx === -1 ? (
              <>
                <div className="bubble-goal-head">
                  <b>{goal.title}</b>
                </div>
                <div className="bubble-goal-sub">{goal.rewardHint}</div>
                <button
                  type="button"
                  className="bubble-go-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickGoalAction(goal.targetScreen);
                  }}
                >
                  {goal.actionLabel} →
                </button>
              </>
            ) : (
              <div className="bubble-quote-text">{CAT_QUOTES[quoteIdx]}</div>
            )}
          </div>
        </div>

        <div
          className="base-abs-big-cat official-pos"
          onClick={() => setQuoteIdx((i) => (i >= CAT_QUOTES.length - 1 ? -1 : i + 1))}
        >
          <SpriteCut cut={IMG007.catNormal} scale={1.34} />
          {blinking ? (
            <span className="ponos-base-cat-blink">
              <SpriteCut cut={IMG007.catBlink} scale={1.34} />
            </span>
          ) : null}
        </div>

        {/* CENTER-BOTTOM: White Fridge 儲藏庫 (sitting next to Gacha Pedestal above bottom wooden bar!) */}
        <button
          type="button"
          className="base-abs-fridge-btn"
          onClick={onOpenStorage}
          title="貓咪儲藏庫 & 藍球兌換"
        >
          <SpriteCut cut={IMG010.storageIcon} scale={1.06} />
          <span className="ponos-fridge-lbl">
            <SpriteCut cut={IMG010.storageText} scale={0.96} />
          </span>
          {storageCount > 0 ? <span className="ponos-red-count">{storageCount}</span> : null}
        </button>

        {/* BOTTOM-RIGHT HORIZONTAL WOODEN GACHA PEDESTAL (0x0640ec4..0x0641550) */}
        <div className="base-abs-gacha-pedestal">
          <button
            type="button"
            className={`ponos-cathead-gacha ${!unlocks.gacha ? 'locked' : ''}`}
            disabled={!unlocks.gacha}
            onClick={() => onOpenGacha('normal')}
            title={unlocks.gacha ? '前往貓咪轉蛋（普通轉蛋 / 藍球）' : '通關世界篇第1章第5關（蒙古）解鎖轉蛋機'}
          >
            <SpriteCut cut={IMG007_UI.gachaNormalHead} scale={1.08} />
            <span className="ponos-ticket-badge silver">{save.normalTickets}</span>
          </button>

          <button
            type="button"
            className={`ponos-cathead-gacha ${!unlocks.gacha ? 'locked' : ''}`}
            disabled={!unlocks.gacha}
            onClick={() => onOpenGacha('rare')}
            title={unlocks.gacha ? '前往稀有轉蛋' : '通關世界篇第1章第5關（蒙古）解鎖轉蛋機'}
          >
            <SpriteCut cut={IMG007_UI.gachaRareHead} scale={1.08} />
            <span className="ponos-ticket-badge gold">{save.rareTickets}</span>
          </button>
        </div>
      </div>

      {/* Bottom Official Smooth Wood Bar: Back Arrow (left) + 道具商店 (center) + 貓罐頭 [GOLD DIGITS] (right) */}
      <PonosBottomBar save={save} onBack={onBackChapters} backTitle="返回篇章 / 模式選擇大廳">
        <button
          type="button"
          className="ponos-shop-pill-btn"
          onClick={onOpenUpgrade}
          title="道具商店 / 貓咪商店"
        >
          <SpriteCut cut={IMG006.itemShopBtn} scale={0.96} />
        </button>
      </PonosBottomBar>

      {/* Official PONOS "選單" Popup Window with Real img007_tw Wide Buttons (寶物清單 / 貓咪圖鑑 / 敵人圖鑑) */}
      {menuOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="ponos-menu-popup" onClick={(e) => e.stopPropagation()}>
            <div className="ponos-menu-popup-head">
              <SpriteCut cut={IMG007_UI.menuTitleText} scale={0.95} />
              <button type="button" className="ponos-close-x" onClick={() => setMenuOpen(false)}>
                <SpriteCut cut={IMG006.closeX} scale={0.48} />
              </button>
            </div>

            <div className="ponos-menu-official-sprites">
              <button
                type="button"
                className="ponos-dock-sprite-btn"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenTreasures();
                }}
              >
                <SpriteCut cut={IMG007_UI.treasureListBtn} scale={0.94} />
              </button>
              <button
                type="button"
                className="ponos-dock-sprite-btn"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenGuide();
                }}
              >
                <SpriteCut cut={IMG007_UI.catGuideBtn} scale={0.94} />
              </button>
              <button
                type="button"
                className="ponos-dock-sprite-btn"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenGuide();
                }}
              >
                <SpriteCut cut={IMG007_UI.enemyGuideBtn} scale={0.94} />
              </button>
            </div>

            <div className="ponos-menu-popup-grid">
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.ototo}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenOtoto();
                }}
              >
                貓咪開發隊 (8砲){!unlocks.ototo ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.userrank}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenUserRank();
                }}
              >
                使用者等級 ({userRank}){!unlocks.userrank ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.catfruit}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenCatfruit();
                }}
              >
                貓薄荷關卡 (16關){!unlocks.catfruit ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.tower}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenTower();
                }}
              >
                12 座官方高塔 (260F){!unlocks.tower ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.sol}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSol();
                }}
              >
                傳奇故事 (827關){!unlocks.sol ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.events}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenEvents();
                }}
              >
                活動 / 狂亂 / XP{!unlocks.events ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.aku}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAku();
                }}
              >
                魔界篇 (49關){!unlocks.aku ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.dojo}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenDojo();
                }}
              >
                貓咪道場{!unlocks.dojo ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.allstages}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAllStages();
                }}
              >
                全 6,429 關檔案館{!unlocks.allstages ? ' 🔒' : ''}
              </button>
              <button
                type="button"
                className={`bc-gold-btn ${save.sandboxMode ? 'primary' : ''}`}
                onClick={onToggleSandbox}
              >
                {save.sandboxMode ? '沙盒模式：開（點此關閉）' : '沙盒模式：關（點此開啟）'}
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenDev();
                }}
              >
                開發者數據檢查器
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
