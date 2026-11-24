import { useEffect, useMemo, useRef, useState } from 'react';
import type { EoCChapterData } from '../engine/battle';
import { BATTLE_ITEM_LIST, getChapterOutbreakClearedCount, getMaxEnergy, isStageUnlocked, type SaveData } from '../game/saveStore';
import { describeRestriction, validateLineupForRestriction } from '../game/restrictions';
import type { ArchiveStageDef, BattleItemsLoadout, StagePackMap, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { IMG006, IMG006_EXT, IMG031 } from './ponos/cuts';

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

// img018_tw.png world map continent rect is (1, 1, 1022, 645); scale up 2.1x for smooth interactive pan
const MAP_SCALE = 2.1;
const MAP_SRC_W = 1022;
const MAP_SRC_H = 645;
const MAP_W = Math.round(MAP_SRC_W * MAP_SCALE);
const MAP_H = Math.round(MAP_SRC_H * MAP_SCALE);
const VIEW_W = 1280;
const VIEW_H = 720;

const TREASURE_CUTS = [null, IMG031.treasureBronze, IMG031.treasureSilver, IMG031.treasureGold];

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
  const [cam, setCam] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; cx: number; cy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
  });

  useEffect(() => {
    const id = window.setInterval(() => setWalkFrame((f) => (f + 1) % 3), 240);
    return () => window.clearInterval(id);
  }, []);

  const chapter = chaptersReq.data?.[chapterIdx] ?? null;
  const stages = chapter?.stages ?? [];
  const selectedStage = stages[selectedStageIdx] ?? stages[0] ?? null;

  const unlockedCount = useMemo(() => {
    if (!chapter) return 1;
    let c = 0;
    for (const st of chapter.stages) {
      if (isStageUnlocked(save, chapter.chapter, st.id)) c++;
    }
    return Math.max(1, c);
  }, [chapter, save]);

  // Smoothly center camera on the selected city whenever selection changes
  useEffect(() => {
    if (!selectedStage?.mapPos) return;
    const px = selectedStage.mapPos.x * MAP_SCALE;
    const py = selectedStage.mapPos.y * MAP_SCALE;
    const nextX = Math.max(0, Math.min(MAP_W - VIEW_W, px - VIEW_W * 0.5));
    const nextY = Math.max(0, Math.min(MAP_H - VIEW_H, py - VIEW_H * 0.44));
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

  const clears = save.clearedStages[selectedStage.code] ?? 0;
  const treasure = save.treasures[selectedStage.code] ?? 0;
  const selUnlocked = isStageUnlocked(save, chapter.chapter, selectedStage.id);
  const outbreakClearedCount = getChapterOutbreakClearedCount(save, chapterIdx);
  const chapterOutbreakStages = outbreakPack?.[`outbreak-ch${chapterIdx}`]?.stages ?? [];
  const selectedOutbreakStage = chapterOutbreakStages.find((s) => s.cityStageId === selectedStage.id) ?? null;
  const selectedOutbreakClears = selectedOutbreakStage ? (save.clearedStages[selectedOutbreakStage.code] ?? 0) : 0;
  const unitByAsset = new Map((unitsReq.data ?? []).map((u) => [u.assetId, u]));
  const restTags = outbreakMode ? [] : describeRestriction(selectedStage.restriction);
  const restCheck =
    save.sandboxMode || outbreakMode
      ? { ok: true, errors: [] }
      : validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, chapter.costMult, selectedStage.restriction);

  return (
    <div className={`bc-map-root ${outbreakMode ? 'outbreak-mode' : ''}`}>
      {/* Interactive Official img018_tw World Map Viewport */}
      <div
        className="bc-map-viewport"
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
          }}
        >
          {/* Official PONOS TW World Map (img018_tw.png rect 1,1,1022,645) */}
          <div
            className="bc-map-continent-img"
            style={{
              width: MAP_W,
              height: MAP_H,
              backgroundImage: `url(${chapter.mapImage ?? '/assets/ui/img018_tw.png'})`,
              backgroundSize: `${Math.round(1024 * MAP_SCALE)}px ${Math.round(1024 * MAP_SCALE)}px`,
              backgroundPosition: `-${Math.round(1 * MAP_SCALE)}px -${Math.round(1 * MAP_SCALE)}px`,
            }}
          />

          {/* SVG Path connecting unlocked cities */}
          <svg className="bc-map-routes" width={MAP_W} height={MAP_H}>
            {stages.slice(0, -1).map((st, i) => {
              const next = stages[i + 1];
              if (!st.mapPos || !next.mapPos) return null;
              const u1 = isStageUnlocked(save, chapter.chapter, st.id);
              const u2 = isStageUnlocked(save, chapter.chapter, next.id);
              if (!u1 && !u2) return null;
              return (
                <line
                  key={st.id}
                  x1={st.mapPos.x * MAP_SCALE}
                  y1={st.mapPos.y * MAP_SCALE}
                  x2={next.mapPos.x * MAP_SCALE}
                  y2={next.mapPos.y * MAP_SCALE}
                  stroke={u2 ? '#ffe066' : 'rgba(255,255,255,0.28)'}
                  strokeWidth={u2 ? 4 : 2}
                  strokeDasharray="8 6"
                />
              );
            })}
          </svg>

          {/* 48 Real City Pins placed at exact mapCordData0_tw.csv coordinates */}
          {stages.map((st) => {
            if (!st.mapPos) return null;
            const unlocked = outbreakMode ? true : isStageUnlocked(save, chapter.chapter, st.id);
            const zCode = `z${chapterIdx}-${String(st.id).padStart(2, '0')}`;
            const cleared = outbreakMode
              ? (save.clearedStages[zCode] ?? 0) > 0
              : (save.clearedStages[st.code] ?? 0) > 0;
            const tr = save.treasures[st.code] ?? 0;
            const isSel = st.id === selectedStage.id;
            const trCut = TREASURE_CUTS[tr];

            return (
              <button
                key={st.id}
                type="button"
                disabled={!unlocked}
                className={`bc-city-pin ${isSel ? 'selected' : ''} ${unlocked ? 'unlocked' : 'locked'}`}
                style={{
                  left: st.mapPos.x * MAP_SCALE,
                  top: st.mapPos.y * MAP_SCALE,
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onSelectStage(st.id)}
                title={`#${st.id + 1} ${st.name}`}
              >
                {isSel ? (
                  <span className="bc-map-walking-cat">
                    <SpriteCut cut={IMG031.walkCatShadow} scale={0.85} className="cat-shadow" />
                    <SpriteCut cut={IMG031.walkCatFrames[walkFrame]} scale={0.95} className="cat-sprite" />
                  </span>
                ) : null}

                <SpriteCut
                  cut={cleared ? IMG031.clearedFlag : IMG031.targetPin}
                  scale={isSel ? 0.95 : 0.72}
                />

                {trCut ? (
                  <span className="bc-city-treasure">
                    <SpriteCut cut={trCut} scale={0.55} />
                  </span>
                ) : null}

                <span className="bc-city-tag">{st.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top Bar: Back + Chapter Info + XP */}
      <div className="bc-map-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">
          {chapter.name} · {outbreakMode ? `🧟 不死生物襲來 ${outbreakClearedCount}/48 (${outbreakClearedCount >= 48 ? '+50' : `+${outbreakClearedCount}`} 統率上限)` : `已解鎖 ${unlockedCount}/48`}
        </div>

        <button
          type="button"
          className={`bc-outbreak-toggle ${outbreakMode ? 'active' : ''}`}
          onClick={() => setOutbreakMode((v) => !v)}
          title="切換不死生物襲來關卡（整章全破 +50 統率力上限，每關首通 +10 貓罐頭）"
        >
          🧟 襲來 {outbreakClearedCount}/48
        </button>

        <div className="bc-energy-pill">
          <span>⚡ {save.energy}/{getMaxEnergy(save)}</span>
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

        <div className="bc-map-quick-nav">
          <button type="button" className="bc-gold-btn" onClick={onOpenLineup}>
            編隊
          </button>
          <button type="button" className="bc-gold-btn" onClick={onOpenUpgrade}>
            升級
          </button>
        </div>

        <div className="bc-base-xp-box">
          <SpriteCut cut={IMG006.xpIcon} scale={0.85} />
          <SpriteNumber value={String(save.xp)} font="xp" scale={0.68} gap={-2} />
        </div>
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      {/* R6: Pre-Battle 6 Battle Items Toggle Bar */}
      <div className="bc-battle-items-bar map-float">
        {BATTLE_ITEM_LIST.map((b) => {
          const active = save.activeBattleItems[b.key];
          const count = save.items[b.itemId] ?? 0;
          const disabled = !active && !save.sandboxMode && count <= 0;
          return (
            <button
              key={b.key}
              type="button"
              disabled={disabled}
              className={`bc-bitem-btn ${active ? 'active' : ''}`}
              onClick={() => onToggleBattleItem(b.key)}
              title={`${b.name}（${b.short}）`}
            >
              <img src={`/assets/items/gatyaitemD_${String(b.itemId).padStart(2, '0')}_f.png`} alt={b.name} />
              <span className="bc-bitem-name">{b.name}</span>
              <span className="bc-bitem-cnt">{save.sandboxMode ? '∞' : `×${count}`}</span>
            </button>
          );
        })}
      </div>

      {/* Bottom City Info + Prev/Next Arrows + Official img031_tw Attack Button */}
      <div className="bc-map-bottombar">
        <button
          type="button"
          className="bc-map-arrow"
          disabled={selectedStageIdx <= 0}
          onClick={() => stepStage(-1)}
          title="上一關"
        >
          <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.78} />
        </button>

        <div className="bc-map-stage-card">
          <div className="bc-map-stage-head">
            <span className="bc-map-stage-num">
              {outbreakMode ? `ZOMBIE ${String(selectedStage.id + 1).padStart(2, '0')}` : `STAGE ${String(selectedStage.id + 1).padStart(2, '0')}`}
            </span>
            <h2>{outbreakMode ? `${selectedStage.name}（不死生物襲來）` : selectedStage.name}</h2>
            {!outbreakMode && TREASURE_CUTS[treasure] ? <SpriteCut cut={TREASURE_CUTS[treasure]!} scale={0.72} /> : null}
          </div>
          <div className="bc-map-stage-meta">
            {outbreakMode ? (
              <>
                <span>統率力 {selectedOutbreakStage?.energy ?? '...'}</span>
                <span>敵城 HP {(selectedOutbreakStage?.baseHp ?? 0).toLocaleString()}</span>
                <span>襲來通關 {selectedOutbreakClears} 次</span>
                <span>🎁 首通 +10 貓罐頭 & 統率力上限 +1（48/48 +50）</span>
              </>
            ) : (
              <>
                <span>統率力 {selectedStage.energy}</span>
                <span>敵城 HP {selectedStage.baseHp.toLocaleString()}</span>
                <span>通關 {clears} 次</span>
                <span>倍率 ×{chapter.enemyMult}</span>
                {restTags.length > 0 ? (
                  <span className={restCheck.ok ? 'rest-tag ok' : 'rest-tag fail'}>
                    ⚠ {restTags.join(' / ')}
                  </span>
                ) : null}
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          className="bc-map-arrow flip"
          disabled={selectedStageIdx >= stages.length - 1 || (!outbreakMode && !isStageUnlocked(save, chapter.chapter, selectedStageIdx + 1))}
          onClick={() => (outbreakMode ? onSelectStage(Math.min(stages.length - 1, selectedStageIdx + 1)) : stepStage(1))}
          title="下一關"
        >
          <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.78} />
        </button>

        <button
          type="button"
          className="bc-attack-btn"
          disabled={outbreakMode ? !selectedOutbreakStage : !selUnlocked || !restCheck.ok}
          title={!restCheck.ok ? `編隊不符出擊限制：${restCheck.errors[0] ?? ''}` : '出擊'}
          onClick={() => {
            if (outbreakMode) {
              if (selectedOutbreakStage) onStartOutbreak(selectedOutbreakStage);
            } else {
              onStartBattle(selectedStage.energy || 0);
            }
          }}
        >
          <SpriteCut cut={IMG031.attackBtnFrame} scale={1.12} />
          <span className="bc-attack-btn-text">
            <SpriteCut cut={IMG031.attackBtnText} scale={1.08} />
          </span>
        </button>
      </div>
    </div>
  );
}
