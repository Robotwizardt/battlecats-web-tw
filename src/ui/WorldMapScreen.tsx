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
import type {
  ArchiveStageDef,
  BattleItemsLoadout,
  CharaGroupDef,
  CotcMapData,
  StagePackMap,
  Unit,
  WorldMapData,
} from '../game/types';
import { useJson } from '../game/useJson';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { StageEnemiesPreview } from './ponos/StageEnemiesPreview';
import { IMG006, IMG006_EXT, IMG008, IMG011_CHAPTER, IMG019_ITEMS, IMG031 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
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
 * - Bottom Smooth Wood Bar: Back Arrow (left) + 升級 / 進化 (center) + 貓罐頭 [GOLD DIGITS] (right)
 */
export function WorldMapScreen({
  save,
  maxEnergy: maxEnergyProp,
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
  const charaGroupsReq = useJson<Record<string, CharaGroupDef>>('/data/charagroups.json');
  const cotcReq = useJson<CotcMapData>('/data/cotc_map.json');
  const worldMapReq = useJson<WorldMapData>('/data/world_map.json');
  const [outbreakMode, setOutbreakMode] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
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

  // 宇宙篇 (CotC) is rendered 1:1 from the authentic cotc_map.json atlas parts — never from a stretched sheet.
  const cotcMap = cotcReq.data ?? null;
  // `EoCChapterData.saga` is typed for EoC/ItF only, so widen it before the CotC check.
  const sagaTag: string | undefined = chapter?.saga;
  const isSpace = sagaTag === 'cotc' || Boolean(chapter?.mapImage?.includes('space'));
  const isFuture = !isSpace && (sagaTag === 'itf' || Boolean(chapter?.mapImage?.includes('_w')));
  const worldVariant = isSpace ? null : (isFuture ? worldMapReq.data?.itf : worldMapReq.data?.eoc) ?? null;
  // All sagas render 1:1 natively: EoC/ItF stage coords are already in 3120x1650 world_map.json space,
  // CotC coords are in 2860x1960 cotc_map.json space.
  const mapScale = 1.0;
  const mapW = isSpace ? (cotcMap?.canvas?.width ?? 2860) : (worldVariant?.canvas?.width ?? 3120);
  const mapH = isSpace ? (cotcMap?.canvas?.height ?? 1960) : (worldVariant?.canvas?.height ?? 1650);

  useEffect(() => {
    if (!selectedStage?.mapPos) return;
    const px = selectedStage.mapPos.x * mapScale;
    const py = selectedStage.mapPos.y * mapScale;
    const nextX = Math.max(0, Math.min(mapW - VIEW_W, px - VIEW_W * 0.45));
    const nextY = Math.max(0, Math.min(mapH - VIEW_H, py - VIEW_H * 0.52));
    setCam({ x: nextX, y: nextY });
  }, [selectedStage, mapScale, mapW, mapH]);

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

  const maxEnergy = maxEnergyProp ?? getMaxEnergy(save);
  const selUnlocked = isStageUnlocked(save, chapter.chapter, selectedStage.id);
  const outbreakClearedCount = getChapterOutbreakClearedCount(save, chapterIdx);
  const chapterOutbreakStages = outbreakPack?.[`outbreak-ch${chapterIdx}`]?.stages ?? [];
  const selectedOutbreakStage = chapterOutbreakStages.find((s) => s.cityStageId === selectedStage.id) ?? null;
  const unitByAsset = new Map((unitsReq.data ?? []).map((u) => [u.assetId, u]));
  const restTags = outbreakMode ? [] : describeRestriction(selectedStage.restriction, charaGroupsReq.data);
  const restCheck =
    save.sandboxMode || outbreakMode
      ? { ok: true, errors: [] }
      : validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, chapter.costMult, selectedStage.restriction, charaGroupsReq.data);

  // 1:1 Android 13 World Map top strip: ONLY unlocked prev / active / next (max 3 plates, never locked ??? spam!)
  const prevStage = selectedStageIdx > 0 ? stages[selectedStageIdx - 1] : null;
  const nextStage =
    selectedStageIdx + 1 < stages.length &&
    (outbreakMode || isStageUnlocked(save, chapter.chapter, selectedStageIdx + 1))
      ? stages[selectedStageIdx + 1]
      : null;
  const hasAnyBattleItem =
    save.sandboxMode || BATTLE_ITEM_LIST.some((b) => (save.items[b.itemId] ?? 0) > 0 || save.activeBattleItems[b.key]);
  const showOutbreakBadge = outbreakClearedCount > 0 || (save.clearedStages['eoc1-06'] ?? 0) > 0 || save.sandboxMode;

  return (
    <div className={`ponos-map-root ${outbreakMode ? 'outbreak-mode' : ''}`}>
      {/* Official Smooth Wood Top Bar: Left 關卡選擇 + Right 經驗值 XP [GOLD DIGITS] */}
      <PonosTopBar titleCut={IMG008.titleStageSelect} save={save} />

      {/* Interactive World Map Viewport */}
      <div
        className="ponos-map-viewport"
        style={{
          background: isSpace ? '#05060f' : (worldVariant?.oceanColor ?? (isFuture ? '#7ac5d8' : '#dcdfd1')),
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.sx;
          const dy = e.clientY - dragRef.current.sy;
          setCam({
            x: Math.max(0, Math.min(mapW - VIEW_W, dragRef.current.cx - dx)),
            y: Math.max(0, Math.min(mapH - VIEW_H, dragRef.current.cy - dy)),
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
          className={`bc-map-canvas-layer ${isSpace ? 'cotc-space' : ''}`}
          style={{
            width: mapW,
            height: mapH,
            transform: `translate(${-cam.x}px, ${-cam.y}px)`,
            ...(isSpace
              ? {}
              : { background: worldVariant?.oceanColor ?? (isFuture ? '#7ac5d8' : '#dcdfd1') }),
          }}
        >

          {/* CotC: ALL 37 official cosmic planet / nebula sprites cut 1:1 from img030_space + img018_space atlases */}
          {isSpace && cotcMap ? (
            <div
              className="bc-cotc-planet-layer"
              style={{ position: 'absolute', inset: 0, zIndex: 0, isolation: 'isolate', pointerEvents: 'none' }}
            >
              {cotcMap.parts.map((part, pi) => (
                <div
                  key={`cotc-part-${pi}`}
                  className="bc-cotc-planet"
                  style={{
                    position: 'absolute',
                    left: part.x - part.pivotX,
                    top: part.y - part.pivotY,
                    width: part.cutW,
                    height: part.cutH,
                    backgroundImage: 'url(' + part.atlas + ')',
                    backgroundPosition: '-' + part.cutX + 'px -' + part.cutY + 'px',
                    backgroundSize: part.atlasW + 'px ' + part.atlasH + 'px',
                    backgroundRepeat: 'no-repeat',
                    transformOrigin: part.pivotX + 'px ' + part.pivotY + 'px',
                    transform:
                      'scale(' + part.scaleX + ',' + part.scaleY + ') rotate(' + part.rotationDeg + 'deg)',
                    zIndex: 1,
                    pointerEvents: 'none',
                  }}
                />
              ))}
            </div>
          ) : null}

          {/* Authentic EoC / ItF map: 21 atlas-cut tiles read 1:1 from world_map.json (seamless, no guessed overlays) */}
          {!isSpace && worldVariant ? (
            <div
              className="bc-world-map-tile-layer"
              style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none' }}
            >
              {worldVariant.tiles.map((tile, ti) => (
                <div
                  key={`wm-tile-${ti}`}
                  className="bc-world-map-tile"
                  style={{
                    position: 'absolute',
                    left: tile.x,
                    top: tile.y,
                    width: tile.cutW,
                    height: tile.cutH,
                    backgroundImage: `url(${tile.atlas})`,
                    backgroundPosition: `-${tile.cutX}px -${tile.cutY}px`,
                    backgroundSize: `${tile.atlasW}px ${tile.atlasH}px`,
                    backgroundRepeat: 'no-repeat',
                    pointerEvents: 'none',
                  }}
                />
              ))}
            </div>
          ) : null}

          {/* Official WHITE DOTTED ROUTES between cities (matching appstore_tw_0.jpg & jp_0.jpg!) */}
          <svg className="bc-map-routes" width={mapW} height={mapH}>
            {stages.slice(0, -1).map((st, i) => {
              const next = stages[i + 1];
              if (!st.mapPos || !next.mapPos) return null;
              const u1 = outbreakMode || isStageUnlocked(save, chapter.chapter, st.id);
              const u2 = outbreakMode || isStageUnlocked(save, chapter.chapter, next.id);
              if (!u1 && !u2) return null;
              return (
                <g key={st.id}>
                  <line
                    x1={st.mapPos.x * mapScale}
                    y1={st.mapPos.y * mapScale}
                    x2={next.mapPos.x * mapScale}
                    y2={next.mapPos.y * mapScale}
                    stroke={isSpace ? 'rgba(180, 220, 255, 0.45)' : 'rgba(40, 28, 16, 0.45)'}
                    strokeWidth={8}
                    strokeLinecap="round"
                    strokeDasharray="1 14"
                  />
                  <line
                    x1={st.mapPos.x * mapScale}
                    y1={st.mapPos.y * mapScale}
                    x2={next.mapPos.x * mapScale}
                    y2={next.mapPos.y * mapScale}
                    stroke="#ffffff"
                    strokeWidth={5}
                    strokeLinecap="round"
                    strokeDasharray="1 14"
                  />
                </g>
              );
            })}
          </svg>

          {/* Official RED DOT CITY PINS + Walking White Cat (1:1 Android 13: only show unlocked cities!) */}
          {stages.map((st) => {
            if (!st.mapPos) return null;
            const unlocked = outbreakMode ? true : isStageUnlocked(save, chapter.chapter, st.id);
            if (!unlocked) return null;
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
                  left: st.mapPos.x * mapScale,
                  top: st.mapPos.y * mapScale,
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

        {/* TOP OF MAP: 1:1 Android 13 Stage Plates (prev dimmed | CENTER WHITE ACTIVE | next dimmed) with 統率力 -X directly beneath! */}
        <div className="map-top-city-ribbon real-1to1" onPointerDown={(e) => e.stopPropagation()}>
          {prevStage ? (
            <button
              type="button"
              className="map-blue-arrow left"
              onClick={() => stepStage(-1)}
              title="上一關"
            >
              <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.68} />
            </button>
          ) : (
            <span className="map-blue-arrow-spacer" />
          )}

          <div className="map-top-city-cards real-1to1">
            {[
              { st: prevStage, role: 'side' as const },
              { st: selectedStage, role: 'center' as const },
              { st: nextStage, role: 'side' as const },
            ].map(({ st, role }, slotIdx) => {
              if (!st) {
                return <div key={`empty-${slotIdx}`} className="map-stage-slot-placeholder" />;
              }
              const isSel = role === 'center';
              const tr = save.treasures[st.code] ?? 0;
              const cl = save.clearedStages[st.code] ?? 0;
              const obStage = outbreakMode ? chapterOutbreakStages.find((s) => s.cityStageId === st.id) : null;
              const energyVal = outbreakMode ? (obStage?.energy ?? st.energy) : st.energy;

              return (
                <div key={st.id} className={`map-real-stage-plate-wrap ${isSel ? 'active' : 'side'}`}>
                  <button
                    type="button"
                    className={`map-real-stage-plate ${isSel ? 'active' : 'side'}`}
                    onClick={() => onSelectStage(st.id)}
                  >
                    {cl > 0 ? <span className="plate-clear-tag">CLEAR!</span> : null}
                    {!outbreakMode && TREASURE_CUTS[tr] ? (
                      <span className="plate-treasure-star">
                        <SpriteCut cut={TREASURE_CUTS[tr]!} scale={0.76} />
                      </span>
                    ) : null}
                    <span className="plate-city-name">{st.name}</span>
                  </button>
                  <div className="plate-energy-under">
                    <span className="plate-energy-lbl">統率力</span>
                    <span className="plate-energy-val">-{energyVal}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {nextStage ? (
            <button
              type="button"
              className="map-blue-arrow right"
              onClick={() => stepStage(1)}
              title="下一關"
            >
              <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.68} />
            </button>
          ) : (
            <span className="map-blue-arrow-spacer" />
          )}
        </div>

        {/* 寶物嘉年華: always-on 100% Superior Gold Treasure drop on victory */}
        <div
          style={{
            position: 'absolute',
            top: 136,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 12,
            padding: '5px 18px',
            border: '2px solid #7a4a12',
            borderRadius: 999,
            background: 'linear-gradient(180deg, #fff7d6 0%, #f3cf63 52%, #d99b1f 100%)',
            boxShadow: '0 3px 0 #7a4a12, 0 5px 12px rgba(0, 0, 0, 0.38)',
            color: '#4a2500',
            fontSize: 16,
            fontWeight: 900,
            letterSpacing: 0.5,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.7)',
          }}
        >
          寶物嘉年華 100% · 過關必得金寶
        </div>

        {/* BOTTOM-LEFT ABOVE BACK: Outbreak Badge only once unlocked */}
        {showOutbreakBadge ? (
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
        ) : null}

        {battleError ? <div className="bc-toast">{battleError}</div> : null}

        {/* BOTTOM-RIGHT CLUSTER: 1:1 Android 13 統率力 green-LCD pill + 戰鬥開始!! */}
        <div className="map-official-br-cluster real-1to1" onPointerDown={(e) => e.stopPropagation()}>
          {restTags.length > 0 ? (
            <div className={`map-br-rest-pill ${restCheck.ok ? 'ok' : 'fail'}`}>限制：{restTags.join(' / ')}</div>
          ) : null}

          <div className="map-br-energy-row" style={{ gap: 8 }}>
            <button
              type="button"
              className="bc-stage-preview-btn"
              onClick={() => setPreviewOpen(true)}
              title="查看本關敵人陣容與屬性倍率"
            >
              敵人情報
            </button>
            <div className="map-real-energy-pill" title={`統率力 ${save.energy}/${maxEnergy}（點擊 + 使用首領旗補滿）`}>
              <span className="energy-zh">統率力</span>
              <span className="energy-lcd-green">{save.energy}</span>
              <button
                type="button"
                className="ponos-plus-btn"
                disabled={!save.sandboxMode && save.leadership < 1}
                onClick={onUseLeadership}
                title={`使用首領旗補滿統率力（持有 ${save.leadership} 面）`}
              >
                <SpriteCut cut={IMG006.catfoodPlus} scale={0.92} />
              </button>
            </div>
          </div>

          <div className="map-br-action-row">
            {save.unlockedAssetIds.length >= 2 || save.sandboxMode ? (
              <button type="button" className="ponos-equip-sq-btn map-equip-tagged" onClick={onOpenLineup} title="隊伍編成">
                <span className="equip-slot-num-tag">隊伍 {save.activeLineupSlot + 1}</span>
                <SpriteCut cut={IMG031.equipSquareBtn} scale={1.1} />
              </button>
            ) : null}

            <button
              type="button"
              className="bc-attack-btn real-1to1"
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
              <SpriteCut cut={IMG031.attackBtnFrame} scale={1.12} />
              <span className="bc-attack-btn-text">
                <SpriteCut cut={IMG031.attackBtnText} scale={1.08} />
              </span>
            </button>
          </div>

          {hasAnyBattleItem ? (
            <div className="map-br-items-row">
              {BATTLE_ITEM_LIST.map((b, bi) => {
                const active = save.activeBattleItems[b.key];
                const count = save.items[b.itemId] ?? 0;
                const disabled = !active && !save.sandboxMode && count <= 0;
                const iconCut = active ? IMG019_ITEMS.on[bi] : IMG019_ITEMS.off[bi];
                return (
                  <button
                    key={b.key}
                    type="button"
                    disabled={disabled}
                    className={`map-circle-item-btn official-sprite ${active ? 'active' : ''}`}
                    onClick={() => onToggleBattleItem(b.key)}
                    title={`${b.name}（${b.short}）`}
                  >
                    <span className="circle-item-sprite-wrap">
                      <SpriteCut cut={iconCut} scale={0.96} />
                      {active ? (
                        <span className="circle-item-active-ring">
                          <SpriteCut cut={IMG019_ITEMS.ringYellow} scale={0.96} />
                        </span>
                      ) : null}
                    </span>
                    <span className="circle-item-cnt">×{save.sandboxMode ? '∞' : count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      {/* Bottom Official Smooth Wood Bar */}
      <PonosBottomBar save={save} onBack={onBack} backTitle="返回貓咪基地">
        {save.unlockedAssetIds.length >= 2 || save.sandboxMode ? (
          <button
            type="button"
            className="ponos-wood-pill-btn active"
            onClick={onOpenUpgrade}
            title="前往升級 / 進化角色"
          >
            強化角色 / 科技
          </button>
        ) : null}
      </PonosBottomBar>
      {previewOpen && (outbreakMode ? selectedOutbreakStage : selectedStage) ? (
        <StageEnemiesPreview
          stage={(outbreakMode ? selectedOutbreakStage! : selectedStage)}
          chapterEnemyMult={outbreakMode ? 1.0 : chapter.enemyMult}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
    </div>
  );
}
