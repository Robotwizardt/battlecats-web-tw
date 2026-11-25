import { useEffect, useState } from 'react';
import { getFeatureUnlocks } from '../game/progression';
import { getChapterOutbreakClearedCount, isStageUnlocked, type SaveData } from '../game/saveStore';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006_EXT, IMG008, IMG011, IMG011_CHAPTER, IMG011_FUTURE, IMG011_SPACE, type CutRect } from './ponos/cuts';

interface Props {
  save: SaveData;
  chapterIdx: number;
  onEnterChapterBase: (chapterIdx: number) => void;
  onOpenSol: () => void;
  onOpenEvents: () => void;
  onOpenDojo: () => void;
  onOpenAku: () => void;
  onOpenTower: () => void;
  onOpenAllStages: () => void;
  onUseLeadership: () => void;
  onBackTitle: () => void;
}

type SagaGroup = 'main' | 'eoc' | 'itf' | 'cotc';

interface ModeSlide {
  id: string;
  shortLabel: string;
  cut: CutRect;
  unlocked: boolean;
  bubbleText: string;
  footerText?: string;
  showTreasureLabel?: boolean;
  showOutbreak?: boolean;
  isEventCard?: boolean;
  onActivate: () => void;
}

const CHAPTER_CARDS: { idx: number; saga: 'eoc' | 'itf' | 'cotc'; label: string; cut: CutRect }[] = [
  { idx: 0, saga: 'eoc', label: '世界篇 第1章', cut: IMG011.ch1Card },
  { idx: 1, saga: 'eoc', label: '世界篇 第2章', cut: IMG011.ch2Card },
  { idx: 2, saga: 'eoc', label: '世界篇 第3章', cut: IMG011.ch3Card },
  { idx: 3, saga: 'itf', label: '未來篇 第1章', cut: IMG011_FUTURE.ch1Card },
  { idx: 4, saga: 'itf', label: '未來篇 第2章', cut: IMG011_FUTURE.ch2Card },
  { idx: 5, saga: 'itf', label: '未來篇 第3章', cut: IMG011_FUTURE.ch3Card },
  { idx: 6, saga: 'cotc', label: '宇宙篇 第1章', cut: IMG011_SPACE.ch1Card },
  { idx: 7, saga: 'cotc', label: '宇宙篇 第2章', cut: IMG011_SPACE.ch2Card },
  { idx: 8, saga: 'cotc', label: '宇宙篇 第3章', cut: IMG011_SPACE.ch3Card },
];

function getChapterGoldCount(save: SaveData, chIdx: number): number {
  const pref = chIdx < 3 ? `eoc${chIdx + 1}` : chIdx < 6 ? `itf${chIdx - 2}` : `cotc${chIdx - 5}`;
  let cnt = 0;
  for (let i = 0; i < 48; i++) {
    const code =
      chIdx === 1 && i === 47 ? 'stage49' : chIdx === 2 && i === 47 ? 'stage50' : `${pref}-${String(i).padStart(2, '0')}`;
    if ((save.treasures[code] ?? 0) === 3) cnt++;
  }
  return cnt;
}

/**
 * 1:1 PONOS Chapter & Mode Select Hall (libnative-lib.so 0x0654f6c..0x06588c0):
 * - Single horizontal 3-card sliding ribbon centered at y=172..472 (640p) with big left/right arrows
 * - Official yellow speech bubble (img011_00_chapter_button cut 8) directly above active card
 * - Top-right Aku Portal swirl shortcut (cuts 38 & 40)
 * - Real img008_tw.png Japanese Kumiko top & bottom bars
 */
export function ChapterSelectScreen({
  save,
  onEnterChapterBase,
  onOpenSol,
  onOpenEvents,
  onOpenDojo,
  onOpenAku,
  onOpenAllStages,
  onUseLeadership,
  onBackTitle,
}: Props) {
  const [group, setGroup] = useState<SagaGroup>('main');
  const [focusIdx, setFocusIdx] = useState(0);

  const unlocks = getFeatureUnlocks(save);
  const eoc1Done = (save.clearedStages['eoc1-47'] ?? 0) > 0;
  const itfUnlocked = isStageUnlocked(save, 4, 0);
  const cotcUnlocked = isStageUnlocked(save, 7, 0);

  const mainSlides: ModeSlide[] = [
    {
      id: 'eoc',
      shortLabel: '世界篇',
      cut: eoc1Done || save.sandboxMode ? IMG011_CHAPTER.eocCard : IMG011_CHAPTER.eoc1IntroCard,
      unlocked: true,
      bubbleText: eoc1Done
        ? '征服世界 3 大篇章！點擊選擇第 1～3 章貓咪基地'
        : '貓咪軍團登場！！點擊進入世界篇第 1 章貓咪基地！',
      footerText: `${getChapterGoldCount(save, 0)}/48`,
      showTreasureLabel: true,
      showOutbreak: eoc1Done && getChapterOutbreakClearedCount(save, 0) < 48,
      onActivate: () => (eoc1Done || save.sandboxMode ? (setGroup('eoc'), setFocusIdx(0)) : onEnterChapterBase(0)),
    },
    {
      id: 'itf',
      shortLabel: '未來篇',
      cut: IMG011_CHAPTER.itfCard,
      unlocked: itfUnlocked,
      bubbleText: itfUnlocked ? '迎戰異星戰士入侵！點擊選擇未來篇第 1～3 章' : '🔒 通關世界篇第 1 章「月球」後解鎖未來篇！',
      footerText: itfUnlocked ? `${getChapterGoldCount(save, 3)}/48` : '世界1月球解鎖',
      showTreasureLabel: itfUnlocked,
      onActivate: () => {
        if (itfUnlocked) {
          setGroup('itf');
          setFocusIdx(0);
        }
      },
    },
    {
      id: 'cotc',
      shortLabel: '宇宙篇',
      cut: IMG011_CHAPTER.cotcCard,
      unlocked: cotcUnlocked,
      bubbleText: cotcUnlocked ? '向浩瀚銀河進軍！點擊選擇宇宙篇第 1～3 章' : '🔒 通關世界篇第 1 章「月球」後解鎖宇宙篇！',
      footerText: cotcUnlocked ? `${getChapterGoldCount(save, 6)}/48` : '世界1月球解鎖',
      showTreasureLabel: cotcUnlocked,
      onActivate: () => {
        if (cotcUnlocked) {
          setGroup('cotc');
          setFocusIdx(0);
        }
      },
    },
    {
      id: 'sol',
      shortLabel: '傳奇故事',
      cut: IMG011_CHAPTER.legendCard,
      unlocked: unlocks.sol,
      bubbleText: unlocks.sol ? '舊傳奇 / 真傳奇 / 零傳奇全 827 關卡等著你挑戰！' : '🔒 通關世界篇第 1 章「日本（第7關）」解鎖傳奇故事！',
      footerText: unlocks.sol ? '827 關' : '世界1第7關解鎖',
      onActivate: () => {
        if (unlocks.sol) onOpenSol();
      },
    },
    {
      id: 'events',
      shortLabel: '活動關卡',
      cut: IMG011_CHAPTER.eventCard,
      unlocked: unlocks.events,
      isEventCard: true,
      bubbleText: unlocks.events ? '狂亂 / 大狂亂 / XP 游擊 / 超獸討伐活動關卡！' : '🔒 通關世界篇第 1 章「日本（第7關）」解鎖活動關卡！',
      footerText: unlocks.events ? '活動 / 狂亂' : '世界1第7關解鎖',
      onActivate: () => {
        if (unlocks.events) onOpenEvents();
      },
    },
    {
      id: 'dojo',
      shortLabel: '貓咪道場',
      cut: IMG011_CHAPTER.dojoCard,
      unlocked: unlocks.dojo,
      bubbleText: unlocks.dojo ? '限時積分挑戰賽！測試貓咪軍團的極限火力！' : '🔒 通關世界篇第 1 章「日本（第7關）」解鎖貓咪道場！',
      footerText: unlocks.dojo ? '段位道場' : '世界1第7關解鎖',
      onActivate: () => {
        if (unlocks.dojo) onOpenDojo();
      },
    },
    {
      id: 'labyrinth',
      shortLabel: '全 6,429 關',
      cut: IMG011_CHAPTER.labyrinthCard,
      unlocked: unlocks.allstages,
      bubbleText: unlocks.allstages
        ? '地底迷宮與 TW 15.7.0 全部 6,429 關官方完整檔案館！'
        : '🔒 通關世界篇第 1 章「日本（第7關）」解鎖全關卡檔案館！',
      footerText: unlocks.allstages ? '全 6,429 關' : '世界1第7關解鎖',
      onActivate: () => {
        if (unlocks.allstages) onOpenAllStages();
      },
    },
  ];

  const subSlides: ModeSlide[] = CHAPTER_CARDS.filter((c) => c.saga === group).map((ch) => {
    const unlocked = isStageUnlocked(save, ch.idx + 1, 0);
    const gold = getChapterGoldCount(save, ch.idx);
    const zCnt = getChapterOutbreakClearedCount(save, ch.idx);
    return {
      id: `ch-${ch.idx}`,
      shortLabel: ch.label,
      cut: ch.cut,
      unlocked,
      bubbleText: unlocked
        ? `${ch.label} · 最棒的寶物 ${gold}/48 · 不死襲來 ${zCnt}/48`
        : `🔒 通關前一章「月球」後解鎖 ${ch.label}`,
      footerText: `${gold}/48`,
      showTreasureLabel: true,
      onActivate: () => {
        if (unlocked) onEnterChapterBase(ch.idx);
      },
    };
  });

  const slides = group === 'main' ? mainSlides : subSlides;
  const safeIdx = Math.min(focusIdx, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIdx];

  const step = (delta: number) => {
    setFocusIdx((cur) => (cur + delta + slides.length) % slides.length);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'Enter' && activeSlide?.unlocked) activeSlide.onActivate();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const prevIdx = (safeIdx - 1 + slides.length) % slides.length;
  const nextIdx = (safeIdx + 1) % slides.length;

  return (
    <div className="ponos-chapter-root">
      <PonosTopBar
        titleCut={IMG008.titleMoveBase}
        save={save}
        onUseLeadership={onUseLeadership}
      />

      <main className="ponos-chapter-carousel-stage">
        {/* Top-right Aku Portal Shortcut (img011_00_chapter_button cuts 38 & 40) */}
        {group === 'main' ? (
          <button
            type="button"
            className={`ponos-aku-portal-btn ${!unlocks.aku ? 'locked' : ''}`}
            disabled={!unlocks.aku}
            onClick={onOpenAku}
            title={unlocks.aku ? '前往魔界篇 49 關' : '通關世界篇第3章月球解鎖魔界之門'}
          >
            <SpriteCut cut={IMG011_CHAPTER.akuPortal} scale={0.86} />
            <SpriteCut cut={IMG011_CHAPTER.akuPortalText} scale={0.92} />
          </button>
        ) : null}

        {/* Official PONOS Yellow Speech Bubble right above the centered active card (img011 cut 8) */}
        {activeSlide ? (
          <div className="ponos-chapter-bubble">
            <SpriteCut cut={IMG011_CHAPTER.yellowBubble} scale={1.68} />
            <div className="ponos-chapter-bubble-txt">{activeSlide.bubbleText}</div>
          </div>
        ) : null}

        {/* Authentic Single-Row 3-Card Horizontal Ribbon with Official Left/Right Orange Arrows */}
        <div className="ponos-ribbon-row">
          <button type="button" className="ponos-ribbon-arrow left" onClick={() => step(-1)} title="左切換">
            <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.84} />
          </button>

          <div className="ponos-ribbon-cards">
            {[
              { idx: prevIdx, pos: 'side left' },
              { idx: safeIdx, pos: 'center' },
              { idx: nextIdx, pos: 'side right' },
            ].map(({ idx, pos }) => {
              const s = slides[idx];
              if (!s) return null;
              const isCenter = pos === 'center';
              return (
                <button
                  key={`${pos}-${s.id}`}
                  type="button"
                  className={`ponos-ribbon-card ${pos} ${s.isEventCard ? 'event-card' : ''} ${!s.unlocked ? 'locked' : ''}`}
                  onClick={() => {
                    if (isCenter) {
                      if (s.unlocked) s.onActivate();
                    } else {
                      setFocusIdx(idx);
                    }
                  }}
                >
                  <SpriteCut cut={s.cut} scale={isCenter ? 1.06 : 0.78} />

                  {s.footerText ? (
                    <div className="ponos-card-footer">
                      {s.showTreasureLabel ? <SpriteCut cut={IMG011_CHAPTER.bestTreasureText} scale={0.68} /> : null}
                      <span>{s.footerText}</span>
                    </div>
                  ) : null}

                  {s.showOutbreak ? (
                    <span className="ponos-card-outbreak">
                      <SpriteCut cut={IMG011_CHAPTER.outbreakCloud} scale={0.62} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <button type="button" className="ponos-ribbon-arrow right" onClick={() => step(1)} title="右切換">
            <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.84} />
          </button>
        </div>
      </main>

      <PonosBottomBar
        save={save}
        onBack={group === 'main' ? onBackTitle : () => { setGroup('main'); setFocusIdx(0); }}
        backTitle={group === 'main' ? '返回標題畫面' : '返回篇章總覽'}
      >
        <div className="ponos-chapter-dots">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              className={`ponos-chapter-dot-btn ${safeIdx === idx ? 'active' : ''} ${!s.unlocked ? 'locked' : ''}`}
              onClick={() => setFocusIdx(idx)}
            >
              {s.shortLabel}
            </button>
          ))}
        </div>
      </PonosBottomBar>
    </div>
  );
}
