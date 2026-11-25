import { useEffect, useRef, useState } from 'react';
import type { EoCChapterData } from '../engine/battle';
import {
  BATTLE_ITEM_LIST,
  getChapterOutbreakClearedCount,
  getMaxEnergy,
  isStageUnlocked,
  type SaveData,
} from '../game/saveStore';
import { describeRestriction, validateLineupForRestriction } from '../game/restrictions';
import type { ArchiveStageDef, BattleItemsLoadout, StagePackMap, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006, IMG008, IMG011_CHAPTER, IMG031 } from './ponos/cuts';

interface Props {
  save: SaveData;
  chapterIdx: number;
  selectedStageIdx: number;
  onSelectStage: (stageIdx: number) => void;
  onStartBattle: (energyCost: number) => void;
  onStartOutbreak: (stage: ArchiveStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  battleError?: string | null;
  onBack: () => void;
  onOpenLineup: () => void;
  onOpenUpgrade: () => void;
}

const MAP_SCALE = 1.95;
const MAP_BASE_W = 1022;
const MAP_SRC_W = 1220;
const MAP_SRC_H = 645;
const MAP_W = Math.round(MAP_SRC_W * MAP_SCALE);
const MAP_H = Math.round(MAP_SRC_H * MAP_SCALE);
const VIEW_W = 1280;
const VIEW_H = 596;

const TREASURE_CUTS = [null, IMG031.treasureBronze, IMG031.treasureSilver, IMG031.treasureGold];

/**
 * 1:1 PONOS Official World Map Screen matched pixel-for-pixel to TW/JP App Store screenshots (appstore_tw_0.jpg, jp_0.jpg):
 * - Top Smooth Wood Bar: 關卡選擇 (left) + 經驗值 XP [GOLD DIGITS] (right)
 * - TOP OF MAP: Horizontal row of white 県ウィンドウ city cards with CLEAR, Treasure medal, 統率力 -X, and blue < > arrows!
 * - MAP: Parchment continents + stitched East Asia + WHITE DOTTED ROUTES + RED DOT CITY PINS + Walking White Cat!
 * - BOTTOM-LEFT ABOVE BACK: Purple 不死生物來襲!! outbreak toggle
 * - BOTTOM-RIGHT ABOVE BOTTOM BAR:
 *     Row 1: Yellow Oval 統率力 [ cur/max ] + Leadership button
 *     Row 2: Yellow Square 編成 (隊伍 N) + Giant Gold 戰鬥開始!! button
 *     Row 3: 6 Circular Battle Item toggles (SPEED UP, 寶物雷達, 土豪貓, 貓型電腦, XP UP, 狙擊手) with x0 counters
 * - Bottom Smooth Wood Bar: Back Arrow (left) + 道具商店 (center) + 貓罐頭 [GOLD DIGITS] (right)
 */
export function WorldMapScreen({
  save,
  chapterIdx,
  selectedStageIdx,
  onSelectStage,
  onStartBattle,
  onStartOutbreak,
  onToggleBattleItem,
  onUseLeadership,
  battleError,
  onBack,
  onOpenLineup,
  onOpenUpgrade,
}: Props) {
  const chaptersReq = useJson<EoCChapterData[]>('/data/stages_eoc.json');
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const [outbreakMode, setOutbreakMode] = useState(false);
  const [outbreakPack, setOutbreakPack] = useState<Record<string, StagePackMap> | null>(null);
  const [walkFrame, setWalkFrame] = useState(0);
  const [cam, setCam] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; cx: number; cy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
  });

  useEffect(() => {
    if (!outbreakMode || outbreakPack) return;
    let alive = true;
    void fetch('/data/stages_packs/outbreaks.json')
      .then((r) => r.json() as Promise<Record<string, StagePackMap>>)
      .then((d) => {
        if (alive) setOutbreakPack(d);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [outbreakMode, outbreakPack]);

  useEffect(() => {
    const id = window.setInterval(() => setWalkFrame((f) => (f + 1) % 3), 240);
    return () => window.clearInterval(id);
  }, []);

  const chapter = chaptersReq.data?.[chapterIdx] ?? null;
  const stages = chapter?.stages ?? [];
  const selectedStage = stages[selectedStageIdx] ?? stages[0] ?? null;

  useEffect(() => {
    if (!selectedStage?.mapPos) return;
    const px = selectedStage.mapPos.x * MAP_SCALE;
    const py = selectedStage.mapPos.y * MAP_SCALE;
    const nextX = Math.max(0, Math.min(MAP_W - VIEW_W, px - VIEW_W * 0.45));
    const nextY = Math.max(0, Math.min(MAP_H - VIEW_H, py - VIEW_H * 0.52));
    setCam({ x: nextX, y: nextY });
  }, [selectedStage]);

  const stepStage = (delta: number) => {
    if (!chapter) return;
    if (outbreakMode) {
      const next = Math.max(0, Math.min(chapter.stages.length - 1, selectedStageIdx + delta));
      onSelectStage(next);
      return;
    }
    let next = selectedStageIdx + delta;
    while (next >= 0 && next < chapter.stages.length) {
      if (isStageUnlocked(save, chapter.chapter, next)) {
        onSelectStage(next);
        return;
      }
      next += delta;
    }
  };

  if (!chapter || !selectedStage) {
    return <div className="bc-screen-center loading">載入世界地圖中…</div>;
  }

  const maxEnergy = getMaxEnergy(save);
  const selUnlocked = isStageUnlocked(save, chapter.chapter, selectedStage.id);
  const outbreakClearedCount = getChapterOutbreakClearedCount(save, chapterIdx);
  const chapterOutbreakStages = outbreakPack?.[`outbreak-ch${chapterIdx}`]?.stages ?? [];
  const selectedOutbreakStage = chapterOutbreakStages.find((s) => s.cityStageId === selectedStage.id) ?? null;
  const unitByAsset = new Map((unitsReq.data ?? []).map((u) => [u.assetId, u]));
  const restTags = outbreakMode ? [] : describeRestriction(selectedStage.restriction);
  const restCheck =
    save.sandboxMode || outbreakMode
      ? { ok: true, errors: [] }
      : validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, chapter.costMult, selectedStage.restriction);

  // Build visible top city ribbon (up to 4 cards around selectedStage, matching official appstore_tw_0.jpg top strip!)
  const topVisibleStages = (() => {
    const start = Math.max(0, Math.min(stages.length - 4, selectedStageIdx - 1));
    return stages.slice(start, start + 4);
  })();

  return (
    <div className={`ponos-map-root ${outbreakMode ? 'outbreak-mode' : ''}`}>
      {/* Official Smooth Wood Top Bar: Left 關卡選擇 + Right 經驗值 XP [GOLD DIGITS] */}
      <PonosTopBar titleCut={IMG008.titleStageSelect} subtitle={chapter.name} save={save} />

      {/* Interactive World Map Viewport */}
      <div
        className="ponos-map-viewport"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.sx;
          const dy = e.clientY - dragRef.current.sy;
          setCam({
            x: Math.max(0, Math.min(MAP_W - VIEW_W, dragRef.current.cx - dx)),
            y: Math.max(0, Math.min(MAP_H - VIEW_H, dragRef.current.cy - dy)),
          });
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
      >
        <div
          className="bc-map-canvas-layer"
          style={{
            width: MAP_W,
            height: MAP_H,
            transform: `translate(${-cam.x}px, ${-cam.y}px)`,
            background: chapter.mapImage?.includes('space')
              ? '#0b1026'
              : 'repeating-linear-gradient(0deg, rgba(130,120,90,0.08) 0 1px, transparent 1px 72px), repeating-linear-gradient(90deg, rgba(130,120,90,0.08) 0 1px, transparent 1px 72px), #dce0d1',
          }}
        >
          {/* Main continent sheet (img018 cut 0: 1,1,1022,645) */}
          <div
            className="bc-map-continent-img"
            style={{
              left: 0,
              top: 0,
              right: 'auto',
              bottom: 'auto',
              width: Math.round(MAP_BASE_W * MAP_SCALE),
              height: MAP_H,
              backgroundImage: `url(${chapter.mapImage ?? '/assets/ui/img018_tw.png'})`,
              backgroundSize: `${Math.round(1024 * MAP_SCALE)}px ${Math.round(1024 * MAP_SCALE)}px`,
              backgroundPosition: `-${Math.round(1 * MAP_SCALE)}px -${Math.round(1 * MAP_SCALE)}px`,
            }}
          />

          {/* Official img018 East Asia / Pacific stitched atlas tiles (Korea+Japan, Taiwan+Philippines, Australia) */}
          {!chapter.mapImage?.includes('space') ? (
            <>
              <div
                className="bc-map-continent-img"
                style={{
                  left: Math.round(986 * MAP_SCALE),
                  top: Math.round(106 * MAP_SCALE),
                  right: 'auto',
                  bottom: 'auto',
                  width: Math.round(248 * MAP_SCALE * 0.78),
                  height: Math.round(190 * MAP_SCALE * 0.78),
                  backgroundImage: `url(${chapter.mapImage ?? '/assets/ui/img018_tw.png'})`,
                  backgroundSize: `${Math.round(1024 * MAP_SCALE * 0.78)}px ${Math.round(1024 * MAP_SCALE * 0.78)}px`,
                  backgroundPosition: `-${Math.round(448 * MAP_SCALE * 0.78)}px -${Math.round(648 * MAP_SCALE * 0.78)}px`,
                }}
              />
              <div
                className="bc-map-continent-img"
                style={{
                  left: Math.round(1004 * MAP_SCALE),
                  top: Math.round(228 * MAP_SCALE),
                  right: 'auto',
                  bottom: 'auto',
                  width: Math.round(84 * MAP_SCALE * 0.78),
                  height: Math.round(224 * MAP_SCALE * 0.78),
                  backgroundImage: `url(${chapter.mapImage ?? '/assets/ui/img018_tw.png'})`,
                  backgroundSize: `${Math.round(1024 * MAP_SCALE * 0.78)}px ${Math.round(1024 * MAP_SCALE * 0.78)}px`,
                  backgroundPosition: `-${Math.round(698 * MAP_SCALE * 0.78)}px -${Math.round(648 * MAP_SCALE * 0.78)}px`,
                }}
              />
              <div
                className="bc-map-continent-img"
                style={{
                  left: Math.round(1008 * MAP_SCALE),
                  top: Math.round(332 * MAP_SCALE),
                  right: 'auto',
                  bottom: 'auto',
                  width: Math.round(192 * MAP_SCALE * 0.8),
                  height: Math.round(150 * MAP_SCALE * 0.8),
                  backgroundImage: `url(${chapter.mapImage ?? '/assets/ui/img018_tw.png'})`,
                  backgroundSize: `${Math.round(1024 * MAP_SCALE * 0.8)}px ${Math.round(1024 * MAP_SCALE * 0.8)}px`,
                  backgroundPosition: `-${Math.round(448 * MAP_SCALE * 0.8)}px -${Math.round(840 * MAP_SCALE * 0.8)}px`,
                }}
              />
            </>
          ) : null}

          {/* Official WHITE DOTTED ROUTES between cities (matching appstore_tw_0.jpg & jp_0.jpg!) */}
          <svg className="bc-map-routes" width={MAP_W} height={MAP_H}>
            {stages.slice(0, -1).map((st, i) => {
              const next = stages[i + 1];
              if (!st.mapPos || !next.mapPos) return null;
              const u1 = outbreakMode || isStageUnlocked(save, chapter.chapter, st.id);
              const u2 = outbreakMode || isStageUnlocked(save, chapter.chapter, next.id);
              if (!u1 && !u2) return null;
              return (
                <g key={st.id}>
                  <line
                    x1={st.mapPos.x * MAP_SCALE}
                    y1={st.mapPos.y * MAP_SCALE}
                    x2={next.mapPos.x * MAP_SCALE}
                    y2={next.mapPos.y * MAP_SCALE}
                    stroke="rgba(40, 28, 16, 0.45)"
                    strokeWidth={8}
                    strokeLinecap="round"
                    strokeDasharray="1 14"
                  />
                  <line
                    x1={st.mapPos.x * MAP_SCALE}
                    y1={st.mapPos.y * MAP_SCALE}
                    x2={next.mapPos.x * MAP_SCALE}
                    y2={next.mapPos.y * MAP_SCALE}
                    stroke="#ffffff"
                    strokeWidth={5}
                    strokeLinecap="round"
                    strokeDasharray="1 14"
                  />
                </g>
              );
            })}
          </svg>

          {/* Official RED DOT CITY PINS + Walking White Cat (matching appstore_tw_0.jpg!) */}
          {stages.map((st) => {
            if (!st.mapPos) return null;
            const unlocked = outbreakMode ? true : isStageUnlocked(save, chapter.chapter, st.id);
            const zCode = `z${chapterIdx}-${String(st.id).padStart(2, '0')}`;
            const cleared = outbreakMode
              ? (save.clearedStages[zCode] ?? 0) > 0
              : (save.clearedStages[st.code] ?? 0) > 0;
            const isSel = st.id === selectedStage.id;

            return (
              <button
                key={st.id}
                type="button"
                disabled={!unlocked}
                className={`bc-city-pin official-dot ${isSel ? 'selected' : ''} ${unlocked ? 'unlocked' : 'locked'} ${cleared ? 'cleared' : ''}`}
                style={{
                  left: st.mapPos.x * MAP_SCALE,
                  top: st.mapPos.y * MAP_SCALE,
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onSelectStage(st.id)}
                title={`#${st.id + 1} ${st.name}`}
              >
                {isSel ? (
                  <span className="bc-map-walking-cat official">
                    <SpriteCut cut={IMG031.walkCatShadow} scale={0.95} className="cat-shadow" />
                    <SpriteCut cut={IMG031.walkCatFrames[walkFrame]} scale={1.08} className="cat-sprite" />
                  </span>
                ) : null}

                <span className={`official-red-dot ${cleared ? 'cleared' : ''}`} />
              </button>
            );
          })}
        </div>

        {/* TOP OF MAP: Official Horizontal Row of White 県ウィンドウ City Cards (matching appstore_tw_0.jpg!) */}
        <div className="map-top-city-ribbon" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="map-blue-arrow left"
            disabled={selectedStageIdx <= 0}
            onClick={() => stepStage(-1)}
            title="上一關"
          >
            ◀
          </button>

          <div className="map-top-city-cards">
            {topVisibleStages.map((st) => {
              const unlocked = outbreakMode ? true : isStageUnlocked(save, chapter.chapter, st.id);
              const isSel = st.id === selectedStage.id;
              const tr = save.treasures[st.code] ?? 0;
              const cl = save.clearedStages[st.code] ?? 0;
              const obStage = outbreakMode ? chapterOutbreakStages.find((s) => s.cityStageId === st.id) : null;
              const energyVal = outbreakMode ? (obStage?.energy ?? st.energy) : st.energy;

              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={!unlocked}
                  className={`map-top-city-card ${isSel ? 'selected' : ''} ${!unlocked ? 'locked' : ''}`}
                  onClick={() => onSelectStage(st.id)}
                >
                  <SpriteCut cut={IMG031.cityWindow} scale={1.12} />
                  <div className="top-city-overlay">
                    {cl > 0 ? <span className="top-city-clear">CLEAR</span> : null}
                    {!outbreakMode && TREASURE_CUTS[tr] ? (
                      <span className="top-city-treasure">
                        <SpriteCut cut={TREASURE_CUTS[tr]!} scale={0.74} />
                      </span>
                    ) : null}
                    <div className="top-city-name">{unlocked ? st.name : '？？？'}</div>
                    <div className="top-city-energy">
                      <SpriteCut cut={IMG031.energySmallLabel} scale={0.58} />
                      <b>-{energyVal}</b>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="map-blue-arrow right"
            disabled={
              selectedStageIdx >= stages.length - 1 ||
              (!outbreakMode && !isStageUnlocked(save, chapter.chapter, selectedStageIdx + 1))
            }
            onClick={() => stepStage(1)}
            title="下一關"
          >
            ▶
          </button>
        </div>

        {/* BOTTOM-LEFT ABOVE BACK: Official Purple Zombie Outbreak Badge (matching appstore_jp_0.jpg!) */}
        <button
          type="button"
          className={`ponos-map-outbreak-bl ${outbreakMode ? 'active' : ''}`}
          onClick={() => setOutbreakMode((v) => !v)}
          onPointerDown={(e) => e.stopPropagation()}
          title="切換不死生物襲來關卡（整章 48/48 統率力上限 +50）"
        >
          <SpriteCut cut={IMG011_CHAPTER.outbreakCloud} scale={0.68} />
          <span className="outbreak-float-cnt">{outbreakClearedCount}/48</span>
        </button>

        {battleError ? <div className="bc-toast">{battleError}</div> : null}

        {/* BOTTOM-RIGHT CLUSTER: EXACT MATCH TO appstore_tw_0.jpg!
            Row 1: Yellow Oval 統率力 [ cur/max ] +
            Row 2: Yellow Square 編成 (隊伍 N) + Giant Gold 戰鬥開始!!
            Row 3: 6 Circular Battle Item Icons with x0 counters underneath */}
        <div className="map-official-br-cluster" onPointerDown={(e) => e.stopPropagation()}>
          {restTags.length > 0 ? (
            <div className={`map-br-rest-pill ${restCheck.ok ? 'ok' : 'fail'}`}>⚠ {restTags.join(' / ')}</div>
          ) : null}

          {/* Row 1: Yellow Oval 統率力 Pill directly above 戰鬥開始!! */}
          <div className="map-br-energy-row">
            <div className="map-official-energy-pill" title="統率力（每分鐘自然回復 1 點，點擊 + 使用首領旗補滿）">
              <SpriteCut cut={IMG031.energyLabel} scale={0.74} />
              <span className="energy-pill-box">
                {save.energy}/{maxEnergy}
              </span>
              <button
                type="button"
                className="ponos-plus-btn"
                disabled={!save.sandboxMode && save.leadership < 1}
                onClick={onUseLeadership}
                title={`使用首領旗補滿統率力（持有 ${save.leadership} 面）`}
              >
                <SpriteCut cut={IMG006.catfoodPlus} scale={0.94} />
              </button>
            </div>
          </div>

          {/* Row 2: Yellow Square 編成 + Giant Gold 戰鬥開始!! */}
          <div className="map-br-action-row">
            <button type="button" className="ponos-equip-sq-btn map-equip-tagged" onClick={onOpenLineup} title="隊伍編成">
              <span className="equip-slot-num-tag">隊伍 {save.activeLineupSlot + 1}</span>
              <SpriteCut cut={IMG031.equipSquareBtn} scale={1.12} />
            </button>

            <button
              type="button"
              className="bc-attack-btn"
              disabled={outbreakMode ? !selectedOutbreakStage : !selUnlocked || !restCheck.ok}
              title={!restCheck.ok ? `編隊不符出擊限制：${restCheck.errors[0] ?? ''}` : '戰鬥開始!!'}
              onClick={() => {
                if (outbreakMode) {
                  if (selectedOutbreakStage) onStartOutbreak(selectedOutbreakStage);
                } else {
                  onStartBattle(selectedStage.energy || 0);
                }
              }}
            >
              <SpriteCut cut={IMG031.attackBtnFrame} scale={1.1} />
              <span className="bc-attack-btn-text">
                <SpriteCut cut={IMG031.attackBtnText} scale={1.06} />
              </span>
            </button>
          </div>

          {/* Row 3: Official 6 Circular Battle Item Buttons with x0 counters underneath */}
          <div className="map-br-items-row">
            {BATTLE_ITEM_LIST.map((b) => {
              const active = save.activeBattleItems[b.key];
              const count = save.items[b.itemId] ?? 0;
              const disabled = !active && !save.sandboxMode && count <= 0;
              return (
                <button
                  key={b.key}
                  type="button"
                  disabled={disabled}
                  className={`map-circle-item-btn ${active ? 'active' : ''}`}
                  onClick={() => onToggleBattleItem(b.key)}
                  title={`${b.name}（${b.short}）`}
                >
                  <span className="circle-item-disc">
                    <img src={`/assets/items/gatyaitemD_${String(b.itemId).padStart(2, '0')}_f.png`} alt={b.name} />
                  </span>
                  <span className="circle-item-cnt">×{save.sandboxMode ? '∞' : count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Official Smooth Wood Bar: Back Arrow (left) + 道具商店 (center) + 貓罐頭 [GOLD DIGITS] (right) */}
      <PonosBottomBar save={save} onBack={onBack} backTitle="返回貓咪基地">
        <button
          type="button"
          className="ponos-shop-pill-btn"
          onClick={onOpenUpgrade}
          title="道具商店 / 升級角色"
        >
          <SpriteCut cut={IMG006.itemShopBtn} scale={0.98} />
        </button>
      </PonosBottomBar>
    </div>
  );
}
