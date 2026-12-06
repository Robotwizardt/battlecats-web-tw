import { useEffect, useState } from 'react';
import type { AccountActions, AuthUser, SyncStatus } from '../game/authStore';
import { getClaimableMissionCount } from '../game/missions';
import { getFeatureUnlocks, getNextProgressionGoal, type ProgressionGoal } from '../game/progression';
import {
  canClaimDailyLoginReward,
  claimDailyLoginRewardInSave,
  computeUserRank,
  FUSUMA_DOOR_UNLOCK_PULLS,
  pullFusumaDoorInSave,
  type SaveData,
} from '../game/saveStore';
import { AccountModal } from './AccountModal';
import type { AudioPrefs } from '../engine/audio/soundManager';
import { soundManager } from '../engine/audio/soundManager';
import { MedalsModal } from './MedalsModal';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { UnitIcon } from './ponos/UnitIcon';
import { IMG007, IMG007_UI, IMG008, IMG009, IMG010 } from './ponos/cuts';
import './account.css';

interface Props {
  save: SaveData;
  user: AuthUser | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  account: AccountActions;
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
  onOpenGuide: (tab?: 'cats' | 'enemies') => void;
  onQuickGoalAction: (target: ProgressionGoal['targetScreen']) => void;
  onToggleSandbox: () => void;
  onUseLeadership: () => void;
  onOpenDev: () => void;
  onOpenAdmin?: () => void;
  onBackChapters: () => void;
  /** Milestone C: optional save updater so the 福引 door can persist Flower Cat (#127). */
  updateSave?: (updater: (prev: SaveData) => SaveData) => void;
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
 *     1) [⇄ 切換篇章] + [使用者等級 wood bar] + [行事曆]
 *     2) 3 Giant Yellow Buttons: 戰鬥開始!! / 升級 / 隊伍編成
 *     3) Official 3 Square Icons RIGHT BELOW 隊伍編成: 選單 / 加碼多多 / 任務 (+ 達成)
 * - Right Screen:
 *     - Upper-right: Official Green (i) Info button
 *     - Center-right: Official Dark-Teal Speech Bubble (img009 cut 2) + Giant Blinking White Cat (img007_000)
 *     - Bottom-center-right above bottom bar: White Fridge 儲藏庫 + Horizontal Wooden Gacha Pedestal (貓咪轉蛋 + 稀有轉蛋)
 * - Bottom Wooden Bar: Bottom-left Round Yellow Back Arrow + Center 每日簽到 + Bottom-right 貓罐頭 [GOLD DIGITS]
 * - Official "選單" Popup contains authentic img007_tw wide buttons: 貓咪圖鑑 / 敵人圖鑑 / 寶物清單 / 開發隊 / 12高塔 / 全6,429關
 */
export function BaseMenuScreen({
  save,
  user,
  syncStatus,
  lastSyncedAt,
  account,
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
  onOpenAdmin,
  onBackChapters,
  updateSave,
}: Props) {
  const [blinking, setBlinking] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(-1);
  const [doorOpen, setDoorOpen] = useState(false);
  const [doorPulls, setDoorPulls] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [medalsOpen, setMedalsOpen] = useState(false);
  const [flowerUnlockOpen, setFlowerUnlockOpen] = useState(false);
  const [dailyNotice, setDailyNotice] = useState('');
  const [audioPrefs, setAudioPrefs] = useState<AudioPrefs>(() => soundManager.getPrefs());

  useEffect(() => soundManager.subscribe(setAudioPrefs), []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 160);
    }, 3400);
    return () => window.clearInterval(id);
  }, []);

  const userRank = computeUserRank(save);
  const isAdmin = user?.role === 'admin';
  const claimableMissions = getClaimableMissionCount(save);
  const unlocks = getFeatureUnlocks(save);
  const goal = getNextProgressionGoal(save);
  const storageCount = save.storage.length + save.blueOrbStorage.length;
  const dailyClaimable = canClaimDailyLoginReward(save);

  const totalDoorPulls = save.doorPullCount + doorPulls;
  const fusumaTitle = save.flowerCatUnlocked
    ? '和室拉門（花盆貓已加入貓咪軍團）'
    : `拉開和室拉門（已拉 ${Math.min(totalDoorPulls, FUSUMA_DOOR_UNLOCK_PULLS)} / ${FUSUMA_DOOR_UNLOCK_PULLS} 次）`;

  const handlePullFusuma = () => {
    setDoorOpen(true);
    window.setTimeout(() => setDoorOpen(false), 680);
    if (!updateSave) {
      setDoorPulls((n) => n + 1);
      return;
    }
    const res = pullFusumaDoorInSave(save);
    updateSave(() => res.next);
    if (res.unlockedFlowerCat) setFlowerUnlockOpen(true);
  };

  const handleDailyCheckIn = () => {
    if (!updateSave) return;
    const res = claimDailyLoginRewardInSave(save);
    if (!res.ok) {
      setDailyNotice(res.error ?? '今日已簽到');
      window.setTimeout(() => setDailyNotice(''), 2200);
      return;
    }
    updateSave(() => res.next);
    setDailyNotice(`每日簽到成功：罐頭 +${res.catfoodEarned} · 銀券 ×${res.normalTicketsEarned}`);
    window.setTimeout(() => setDailyNotice(''), 2800);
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
          title={totalDoorPulls > 0 ? fusumaTitle : '拉開看看門後有什麼…'}
        >
          <SpriteCut cut={IMG009.fusumaRight} scale={1.4} />
        </button>
        {doorOpen && !save.flowerCatUnlocked ? (
          <span className="ponos-fusuma-counter">
            拉門 {Math.min(totalDoorPulls, FUSUMA_DOOR_UNLOCK_PULLS)} / {FUSUMA_DOOR_UNLOCK_PULLS}
          </span>
        ) : null}
      </div>

      {/* Top Official Smooth Wood Bar (Left: 貓咪基地 + [⇄] chapter switch, Right: 經驗值 XP) */}
      <PonosTopBar
        titleCut={IMG008.titleBase}
        titleExtra={
          unlocks.userrank || save.sandboxMode ? (
            <button
              type="button"
              className="base-topbar-switch-btn"
              onClick={onBackChapters}
              title="切換篇章 / 移動至其他貓咪基地"
            >
              <SpriteCut cut={IMG007_UI.switchChapterBtn} scale={0.96} />
            </button>
          ) : null
        }
        save={save}
      />

      {/* Pixel-Exact Official Cat Base Stage (verified directly against Android 13 59d_base_clean.png!) */}
      <div className="ponos-base-exact-layer">
        {/* LEFT TOP ROW: Flush-left wooden User Rank pill + Calendar (matches 59d_base_clean.png 1:1!) */}
        {unlocks.userrank || save.sandboxMode ? (
          <div className="base-abs-ur-strip real-1to1">
            <button
              type="button"
              className="base-wood-rank-pill real-1to1"
              onClick={onOpenUserRank}
              title="查看使用者等級獎勵"
            >
              <span className="ur-info-dot">i</span>
              <span className="ur-lcd-val">{userRank}</span>
              <span className="ur-achieved-badge">
                <SpriteCut cut={IMG007_UI.achievedBadge} scale={0.78} />
              </span>
            </button>

            <button
              type="button"
              className="base-calendar-btn real-1to1"
              onClick={() => (unlocks.events ? onOpenEvents() : setMenuOpen(true))}
              title="活動日程 / 活動關卡"
            >
              <SpriteCut cut={IMG007_UI.calendarBtn} scale={1.06} />
            </button>
          </div>
        ) : null}

        {/* UPPER-RIGHT: Official Green (i) Info button (59d_base_clean.png) */}
        {unlocks.userrank || save.sandboxMode ? (
          <button
            type="button"
            className="base-tr-info-btn"
            onClick={() => setMenuOpen(true)}
            title="系統選單與說明"
          >
            <SpriteCut cut={IMG007_UI.infoBtn} scale={1.06} />
          </button>
        ) : null}

        {/* LEFT MAIN STACK: Official Giant Yellow Buttons + 選單 / 加碼多多 / 任務 directly below */}
        <div className={`base-abs-left-buttons official-stack ${unlocks.userrank || save.sandboxMode ? 'with-ur' : 'clean-top'}`}>
          <button type="button" className="bc-img10-btn primary" onClick={onEnterMap} title="戰鬥開始!!" aria-label="戰鬥開始!!">
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.66} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.startBattleText} scale={1.32} />
            </span>
          </button>

          <button type="button" className="bc-img10-btn" onClick={onOpenUpgrade} title="升級" aria-label="升級">
            <SpriteCut cut={IMG010.menuBtnFrame} scale={1.66} />
            <span className="bc-img10-label">
              <SpriteCut cut={IMG010.powerUpText} scale={1.32} />
            </span>
          </button>

          {save.unlockedAssetIds.length >= 2 || save.sandboxMode ? (
            <button type="button" className="bc-img10-btn" onClick={onOpenLineup} title="隊伍編成" aria-label="隊伍編成">
              <SpriteCut cut={IMG010.menuBtnFrame} scale={1.66} />
              <span className="bc-img10-label">
                <SpriteCut cut={IMG010.lineupText} scale={1.32} />
              </span>
            </button>
          ) : null}

          {/* Official Square Icons directly underneath */}
          <div className="base-left-three-icons">
            <button
              type="button"
              className="base-sq-icon-btn"
              onClick={() => setMenuOpen(true)}
              title="選單（寶物清單 / 貓咪圖鑑 / 敵人圖鑑 / 開發隊 / 12高塔 / 全6,516關）"
            >
              <SpriteCut cut={IMG007_UI.menuBookBtn} scale={0.96} />
            </button>

            {unlocks.gamatoto || save.sandboxMode ? (
              <button
                type="button"
                className="base-sq-icon-btn"
                onClick={onOpenGamatoto}
                title="加碼多多探險隊"
              >
                <SpriteCut cut={IMG007_UI.gamatotoBtn} scale={0.96} />
              </button>
            ) : null}

            {unlocks.missions || save.sandboxMode ? (
              <button
                type="button"
                className="base-sq-icon-btn"
                onClick={onOpenMissions}
                title="貓薄荷任務與貓咪神社"
              >
                <SpriteCut cut={IMG007_UI.missionBtn} scale={0.96} />
                {claimableMissions > 0 ? (
                  <span className="ponos-dock-achieved">
                    <SpriteCut cut={IMG007_UI.achievedBadge} scale={0.86} />
                  </span>
                ) : null}
              </button>
            ) : null}
          </div>
        </div>

        {/* RIGHT: Official Dark-Teal Speech Bubble directly above Bottom-Right Peeking White Cat (1:1 with Android 13 19_catbase_clean.png!) */}
        <div
          className="base-abs-teal-bubble real-1to1"
          onClick={() => setQuoteIdx((i) => (i >= CAT_QUOTES.length - 1 ? -1 : i + 1))}
          title="點擊切換貓咪提示"
        >
          <SpriteCut cut={IMG009.speechBubble} scale={2.12} />
          <div className="ponos-teal-bubble-content real-1to1">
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
          className="base-abs-big-cat real-1to1"
          onClick={() => setQuoteIdx((i) => (i >= CAT_QUOTES.length - 1 ? -1 : i + 1))}
        >
          <SpriteCut cut={IMG007.catNormal} scale={1.48} />
          {blinking ? (
            <span className="ponos-base-cat-blink">
              <SpriteCut cut={IMG007.catBlink} scale={1.48} />
            </span>
          ) : null}
        </div>

        {/* Unified Bottom-Center Wooden Shelf: [儲藏庫 Fridge + 貓咪轉蛋 + 稀有轉蛋] (1:1 with 59d_base_clean.png!) */}
        {unlocks.gacha || storageCount > 0 || save.sandboxMode ? (
          <div className="base-unified-wood-shelf real-1to1">
            <button
              type="button"
              className="base-shelf-fridge-btn"
              onClick={onOpenStorage}
              title="貓咪儲藏庫 & 藍球兌換"
            >
              <SpriteCut cut={IMG010.storageIcon} scale={0.96} />
              <span className="shelf-fridge-lbl">
                <SpriteCut cut={IMG010.storageText} scale={0.92} />
              </span>
              {storageCount > 0 ? <span className="ponos-red-count">{storageCount}</span> : null}
            </button>

            <button
              type="button"
              className="ponos-cathead-gacha real-1to1"
              onClick={() => onOpenGacha('normal')}
              title="前往貓咪轉蛋（普通轉蛋 / 藍球）"
            >
              <SpriteCut cut={IMG007_UI.gachaNormalHead} scale={1.06} />
              {save.normalTickets > 0 ? <span className="ponos-red-ticket-sq">{save.normalTickets}</span> : null}
            </button>

            <button
              type="button"
              className="ponos-cathead-gacha real-1to1"
              onClick={() => onOpenGacha('rare')}
              title="前往稀有轉蛋"
            >
              <SpriteCut cut={IMG007_UI.gachaRareHead} scale={1.06} />
              {save.rareTickets > 0 ? <span className="ponos-red-ticket-sq">{save.rareTickets}</span> : null}
            </button>
          </div>
        ) : null}
      </div>

      {/* Bottom Official Smooth Wood Bar: Back Arrow (left) + 貓罐頭 [GOLD DIGITS] (right) */}
      <PonosBottomBar save={save} onBack={onBackChapters} backTitle="返回篇章 / 模式選擇大廳">
        {dailyClaimable ? (
          <button
            type="button"
            className="ponos-wood-pill-btn"
            onClick={handleDailyCheckIn}
            title="每日簽到：貓罐頭 +30 · 銀券 ×1"
            style={{
              background: 'linear-gradient(180deg, #ffe59a 0%, #e3a92f 100%)',
              borderColor: '#8a5a16',
              color: '#3b2506',
              fontWeight: 800,
            }}
          >
            每日簽到：領 +30 罐頭 · 銀券 ×1
          </button>
        ) : (
          <span
            className="ponos-wood-pill-btn"
            title="今日已簽到，明天再來喵！"
            style={{ opacity: 0.7, cursor: 'default', fontWeight: 700 }}
          >
            今日已簽到
          </span>
        )}
      </PonosBottomBar>

      {dailyNotice ? (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 118,
            transform: 'translateX(-50%)',
            zIndex: 1200,
            background: 'linear-gradient(180deg, #ffe59a 0%, #d99a2b 100%)',
            color: '#3b2506',
            border: '2px solid #7a4d12',
            borderRadius: 999,
            padding: '10px 22px',
            fontWeight: 800,
            boxShadow: '0 6px 18px rgba(0,0,0,.35)',
            pointerEvents: 'none',
          }}
        >
          {dailyNotice}
        </div>
      ) : null}

      {/* Official PONOS Silver-Gray "選單" Popup Window (1:1 with Android 13 20_base_menu_popup.png!) */}
      {menuOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="ponos-menu-popup real-1to1" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="ponos-menu-x-circle" onClick={() => setMenuOpen(false)} title="關閉">
              ×
            </button>
            <div className="ponos-menu-silver-head">
              <SpriteCut cut={IMG007_UI.menuTitleText} scale={0.98} />
            </div>

            <div className="ponos-menu-gray-body">
              <div className="ponos-menu-official-sprites">
              <button
                type="button"
                className="ponos-dock-sprite-btn"
                title="寶物清單"
                aria-label="寶物清單"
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
                title="貓咪圖鑑"
                aria-label="貓咪圖鑑"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenGuide('cats');
                }}
              >
                <SpriteCut cut={IMG007_UI.catGuideBtn} scale={0.94} />
              </button>
              <button
                type="button"
                className="ponos-dock-sprite-btn"
                title="敵人圖鑑"
                aria-label="敵人圖鑑"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenGuide('enemies');
                }}
              >
                <SpriteCut cut={IMG007_UI.enemyGuideBtn} scale={0.94} />
              </button>
              <button
                type="button"
                className="ponos-dock-sprite-btn"
                onClick={() => {
                  setMenuOpen(false);
                  setMedalsOpen(true);
                }}
                title="喵星勳章"
                aria-label="喵星勳章"
              >
                <SpriteCut cut={IMG007_UI.medalBtn} scale={0.94} />
              </button>
            </div>

            {/* Compact audio quick-toggle bar (kept in sync with the shared soundManager) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                margin: '6px 8px 4px',
                padding: '6px 10px',
                borderRadius: 8,
                background: 'rgba(0,0,0,0.22)',
                border: '1px solid rgba(255,255,255,0.14)',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1 }}>音樂與音效</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="bc-gold-btn"
                  style={{ padding: '3px 10px', fontSize: 12 }}
                  onClick={() => {
                    soundManager.unlockFromGesture();
                    soundManager.setBgmMuted(!audioPrefs.bgmMuted);
                  }}
                >
                  BGM：{audioPrefs.bgmMuted ? '關' : '開'}
                </button>
                <button
                  type="button"
                  className="bc-gold-btn"
                  style={{ padding: '3px 10px', fontSize: 12 }}
                  onClick={() => {
                    soundManager.unlockFromGesture();
                    soundManager.setSfxMuted(!audioPrefs.sfxMuted);
                  }}
                >
                  音效：{audioPrefs.sfxMuted ? '關' : '開'}
                </button>
              </div>
            </div>

            <div className="ponos-menu-popup-grid">
              <button
                type="button"
                className="bc-gold-btn ponos-account-menu-btn"
                onClick={() => {
                  setMenuOpen(false);
                  setAccountOpen(true);
                }}
              >
                帳號與雲端存檔（{user ? user.username : '遊客'}）
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                disabled={!unlocks.ototo}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenOtoto();
                }}
              >
                貓咪開發隊 (8砲){!unlocks.ototo ? ' 未解鎖' : ''}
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
                使用者等級 ({userRank}){!unlocks.userrank ? ' 未解鎖' : ''}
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
                貓薄荷關卡 (16關){!unlocks.catfruit ? ' 未解鎖' : ''}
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
                12 座官方高塔 (260F){!unlocks.tower ? ' 未解鎖' : ''}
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
                傳奇故事 (833關){!unlocks.sol ? ' 未解鎖' : ''}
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
                活動 / 狂亂 / XP{!unlocks.events ? ' 未解鎖' : ''}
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
                魔界篇 (49關){!unlocks.aku ? ' 未解鎖' : ''}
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
                貓咪道場{!unlocks.dojo ? ' 未解鎖' : ''}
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
                全 6,516 關檔案館{!unlocks.allstages ? ' 未解鎖' : ''}
              </button>
              {isAdmin ? (
                <>
                  <button
                    type="button"
                    className={`bc-gold-btn ${save.sandboxMode ? 'primary' : ''}`}
                    onClick={onToggleSandbox}
                  >
                    {save.sandboxMode ? '沙盒模式：開（點此關閉）' : '沙盒模式：關（點此開啟）'}
                  </button>
                  <button
                    type="button"
                    className="bc-gold-btn primary"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAdmin?.();
                    }}
                  >
                    管理後台（BCU 關卡 / 帳號）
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
                </>
              ) : null}
            </div>
            </div>
            <div className="ponos-menu-silver-foot" />
          </div>
        </div>
      ) : null}

      {/* 喵星勳章 gallery (official medals.json, 127 medals) */}
      {medalsOpen ? <MedalsModal save={save} onClose={() => setMedalsOpen(false)} /> : null}

      {accountOpen ? (
        <AccountModal
          user={user}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          onClose={() => setAccountOpen(false)}
          onOpenAdmin={onOpenAdmin}
          {...account}
        />
      ) : null}

      {/* 福引 100-pull Easter egg: authentic Flower Cat (#127) */}
      {flowerUnlockOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setFlowerUnlockOpen(false)}>
          <div className="bc-flower-unlock-modal" onClick={(e) => e.stopPropagation()}>
            <UnitIcon src="/assets/units/uni127_f00.png" alt="花盆貓" width={110} height={85} />
            <h2>獲得 EX 角色：花盆貓！</h2>
            <p>已加入貓咪軍團！</p>
            <button type="button" className="bc-gold-btn primary" onClick={() => setFlowerUnlockOpen(false)}>
              確認
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
