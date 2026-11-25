import { useMemo, useState } from 'react';
import { describeRestriction, validateLineupForRestriction } from '../game/restrictions';
import { BATTLE_ITEM_LIST, getMaxEnergy, type SaveData } from '../game/saveStore';
import type {
  ArchiveStageDef,
  BattleItemsLoadout,
  CharaGroupDef,
  GameItemDef,
  StageCatalogData,
  StageCatalogMap,
  StageCatalogStageEntry,
  StagePackMap,
  Unit,
} from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onLaunchStage: (stage: ArchiveStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  onOpenLineup: () => void;
  battleError?: string | null;
  onBack: () => void;
}

const packCache = new Map<string, Record<string, StagePackMap>>();

async function loadStagePack(packFile: string): Promise<Record<string, StagePackMap>> {
  const cached = packCache.get(packFile);
  if (cached) return cached;
  const res = await fetch(`/data/stages_packs/${packFile}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, StagePackMap>;
  packCache.set(packFile, data);
  return data;
}

const PAGE_SIZE = 40;

export function AllStagesScreen({
  save,
  maxEnergy,
  onLaunchStage,
  onToggleBattleItem,
  onUseLeadership,
  onOpenLineup,
  battleError,
  onBack,
}: Props) {
  const catalogReq = useJson<StageCatalogData>('/data/stages_catalog.json');
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const charaGroupsReq = useJson<Record<string, CharaGroupDef>>('/data/charagroups.json');

  const [category, setCategory] = useState<string>('events');
  const [search, setSearch] = useState('');
  const [onlyDrops, setOnlyDrops] = useState(false);
  const [page, setPage] = useState(0);
  const [selectedMapCode, setSelectedMapCode] = useState<string | null>(null);
  const [loadingStageCode, setLoadingStageCode] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const unitByAsset = useMemo(() => {
    const m = new Map<number, Unit>();
    for (const u of unitsReq.data ?? []) m.set(u.assetId, u);
    return m;
  }, [unitsReq.data]);

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const filteredMaps = useMemo(() => {
    const maps = catalogReq.data?.maps ?? [];
    const q = search.trim().toLowerCase();
    return maps.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (onlyDrops && m.dropUnitCount === 0) return false;
      if (!q) return true;
      if (m.mapName.toLowerCase().includes(q) || m.mapCode.toLowerCase().includes(q) || String(m.mapId).includes(q)) {
        return true;
      }
      return m.stages.some(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          (typeof s.dropUnitAssetId === 'number' &&
            (unitByAsset.get(s.dropUnitAssetId)?.name.toLowerCase().includes(q) ?? false)),
      );
    });
  }, [catalogReq.data, category, onlyDrops, search, unitByAsset]);

  const pageCount = Math.max(1, Math.ceil(filteredMaps.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visibleMaps = useMemo(
    () => filteredMaps.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredMaps, safePage],
  );

  const selectedMap: StageCatalogMap | null = useMemo(() => {
    if (selectedMapCode) {
      const hit = filteredMaps.find((m) => m.mapCode === selectedMapCode);
      if (hit) return hit;
    }
    return visibleMaps[0] ?? filteredMaps[0] ?? null;
  }, [filteredMaps, visibleMaps, selectedMapCode]);

  const handleLaunch = async (map: StageCatalogMap, stEntry: StageCatalogStageEntry) => {
    setLocalError(null);
    setLoadingStageCode(stEntry.code);
    try {
      const pack = await loadStagePack(map.pack);
      const packMap = pack[map.mapCode];
      const fullStage = packMap?.stages.find((s) => s.code === stEntry.code);
      if (!fullStage) {
        setLocalError(`找不到關卡資料：${stEntry.code}`);
        return;
      }
      if (!save.sandboxMode && fullStage.restriction) {
        const check = validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, 1.5, fullStage.restriction, charaGroupsReq.data);
        if (!check.ok) {
          setLocalError(`編隊不符出擊限制（${describeRestriction(fullStage.restriction, charaGroupsReq.data).join(' / ')}）：${check.errors[0]}`);
          return;
        }
      }
      onLaunchStage(fullStage);
    } catch (err) {
      setLocalError(`載入關卡分片失敗：${String(err)}`);
    } finally {
      setLoadingStageCode(null);
    }
  };

  if (!catalogReq.data) {
    return <div className="bc-screen-center loading">載入原版 TW 15.7.0 全關卡檔案館（6,400+ 關卡）中…</div>;
  }

  const summary = catalogReq.data.summary;
  const totalClearedArchive = Object.keys(save.clearedStages).length;

  return (
    <div className="bc-ponos-page bc-archive-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">
          🌍 全關卡檔案館 · TW 15.7.0 總收錄 {summary.totalAllStages.toLocaleString()} 關（檔案庫 {summary.packStages.toLocaleString()} 關 / {summary.packMaps} 地圖）
        </div>

        <div className="bc-resource-pills">
          <button type="button" className="bc-mini-dev" onClick={onOpenLineup}>
            ⚔ 調整編隊
          </button>
          <span className="pill-gold">全遊戲通關：{totalClearedArchive}</span>
        </div>
      </div>

      {battleError || localError ? <div className="bc-toast">{battleError ?? localError}</div> : null}

      <div className="bc-cf-prep-row">
        <div className="bc-energy-pill">
          <span>⚡ {save.energy}/{maxEnergy ?? getMaxEnergy(save)}</span>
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

        <div className="bc-battle-items-bar">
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
      </div>

      <div className="bc-archive-toolbar">
        <div className="bc-archive-cats">
          <button
            type="button"
            className={category === 'all' ? 'active' : ''}
            onClick={() => {
              setCategory('all');
              setPage(0);
            }}
          >
            全部 ({summary.packStages})
          </button>
          {catalogReq.data.categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={category === cat.id ? 'active' : ''}
              onClick={() => {
                setCategory(cat.id);
                setPage(0);
              }}
            >
              {cat.label} ({cat.countStages})
            </button>
          ))}
        </div>

        <div className="bc-archive-filters">
          <input
            type="search"
            className="bc-archive-search"
            placeholder="搜尋地圖 / 關卡 / 掉落貓咪名稱或編號…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
          <button
            type="button"
            className={`bc-archive-drop-toggle ${onlyDrops ? 'active' : ''}`}
            onClick={() => {
              setOnlyDrops((v) => !v);
              setPage(0);
            }}
          >
            🎁 僅看掉貓關卡 ({summary.dropUnitStages})
          </button>
        </div>
      </div>

      <div className="bc-archive-split">
        <div className="bc-archive-map-col">
          <div className="bc-archive-pager">
            <span>符合 {filteredMaps.length} 地圖</span>
            <div className="pager-btns">
              <button type="button" disabled={safePage <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                ◀
              </button>
              <span>
                {safePage + 1}/{pageCount}
              </span>
              <button
                type="button"
                disabled={safePage >= pageCount - 1}
                onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              >
                ▶
              </button>
            </div>
          </div>

          <div className="bc-archive-map-list">
            {visibleMaps.map((m) => {
              const clearedInMap = m.stages.filter((s) => (save.clearedStages[s.code] ?? 0) > 0).length;
              const isSel = selectedMap?.mapCode === m.mapCode;
              return (
                <button
                  key={m.mapCode}
                  type="button"
                  className={`bc-archive-map-item ${isSel ? 'selected' : ''} ${clearedInMap >= m.stageCount ? 'all-cleared' : ''}`}
                  onClick={() => setSelectedMapCode(m.mapCode)}
                >
                  <div className="map-item-top">
                    <b>{m.mapName}</b>
                    <span className="map-id-chip">#{m.mapId}</span>
                  </div>
                  <div className="map-item-meta">
                    <span>
                      通關 {clearedInMap}/{m.stageCount}
                    </span>
                    {m.dropUnitCount > 0 ? <span className="drop-pill">🎁 掉貓 ×{m.dropUnitCount}</span> : null}
                  </div>
                </button>
              );
            })}
            {visibleMaps.length === 0 ? <div className="bc-archive-empty">沒有符合條件的地圖</div> : null}
          </div>
        </div>

        <div className="bc-archive-stage-col">
          {selectedMap ? (
            <>
              <div className="bc-archive-stage-head">
                <div>
                  <h2>{selectedMap.mapName}</h2>
                  <p>
                    地圖編號 #{selectedMap.mapId} · 共 {selectedMap.stageCount} 關 · 懶載入分片 <code>{selectedMap.pack}</code>
                    {selectedMap.category === 'outbreaks' ? ' · 過關可提升統率力上限 (+1，整章 48 關 +50) 並獲得 +10 貓罐頭！' : ''}
                  </p>
                </div>
              </div>

              <div className="bc-archive-stage-list">
                {selectedMap.stages.map((st, idx) => {
                  const clears = save.clearedStages[st.code] ?? 0;
                  const dropUnit = typeof st.dropUnitAssetId === 'number' ? unitByAsset.get(st.dropUnitAssetId) : null;
                  const dropItem = typeof st.dropItemId === 'number' ? itemById.get(st.dropItemId) : null;
                  const ownedDrop = typeof st.dropUnitAssetId === 'number' && save.unlockedAssetIds.includes(st.dropUnitAssetId);
                  const isBusy = loadingStageCode === st.code;

                  return (
                    <div key={st.code} className={`bc-archive-stage-card ${clears > 0 ? 'cleared' : ''}`}>
                      <div className="st-main">
                        <div className="st-title-row">
                          <span className="st-num">#{idx + 1}</span>
                          <b>{st.name}</b>
                          {clears > 0 ? <span className="ok">✔ ×{clears}</span> : null}
                          {st.hasRestriction ? <span className="rest-pill">⚠ 出擊限制</span> : null}
                        </div>
                        <div className="st-meta-row">
                          <span>⚡ 統率力 {st.energy}</span>
                          <span>🏰 城HP {st.baseHp.toLocaleString()}</span>
                          {dropUnit ? (
                            <span className="st-drop-chip unit">
                              {dropUnit.icon ? <img src={dropUnit.icon} alt="" /> : null}
                              掉落：{dropUnit.name}（{st.dropChance ?? 100}%{ownedDrop ? ' · 已持有入儲藏室' : ' · NEW!'}）
                            </span>
                          ) : null}
                          {dropItem ? (
                            <span className="st-drop-chip item">
                              {dropItem.icon ? <img src={dropItem.icon} alt="" /> : null}
                              道具：{dropItem.name}（{st.dropChance ?? 100}%）
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="bc-gold-btn primary"
                        disabled={isBusy}
                        onClick={() => void handleLaunch(selectedMap, st)}
                      >
                        {isBusy ? '載入中…' : '出擊 →'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="bc-archive-empty">請從左側選擇地圖</div>
          )}
        </div>
      </div>
    </div>
  );
}
