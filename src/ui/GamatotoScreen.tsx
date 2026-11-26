import { useEffect, useMemo, useState } from 'react';
import {
  CATAMIN_GAMATOTO_HOURS,
  claimGamatotoExpeditionInSave,
  startGamatotoExpeditionInSave,
  useCataminForGamatotoInSave,
  type GamatotoClaimReport,
  type SaveData,
} from '../game/saveStore';
import type { GameItemDef, GamatotoAreaDef, GamatotoData } from '../game/types';
import { useJson } from '../game/useJson';
import { ItemIcon } from './ponos/ItemIcon';
import { PonosBottomBar } from './ponos/PonosChrome';

interface Props {
  save: SaveData;
  onUpdateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

/** Official 喵力達 (Catamin) speed-up rows: A = -1h, B = -3h, C = -6h. */
const CATAMIN_ROWS: { id: 55 | 56 | 57; letter: 'A' | 'B' | 'C' }[] = [
  { id: 55, letter: 'A' },
  { id: 56, letter: 'B' },
  { id: 57, letter: 'C' },
];

/** gamatotoMembers_001.png is a 128×128 sprite sheet: ONLY the 67×65 本体 (body) cell is the cute cat. */
const MEMBER_HEAD_SHEET = '/assets/ui/gamatotoMembers_001.png';
const MEMBER_HEAD_SIZE = '128px 128px';
/** Member hats (gamatotoMembers_002..004.png) are 256×256 sheets with the hat art at (20,70,67,33). */
const MEMBER_HAT_SHEETS = [
  '/assets/ui/gamatotoMembers_002.png',
  '/assets/ui/gamatotoMembers_003.png',
  '/assets/ui/gamatotoMembers_004.png',
];
const MEMBER_HAT_POS = '-20px -70px';
const MEMBER_HAT_SIZE = '256px 256px';

function formatRemaining(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function GamatotoScreen({ save, onUpdateSave, onBack }: Props) {
  const gamaReq = useJson<GamatotoData>('/data/gamatoto.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [report, setReport] = useState<GamatotoClaimReport | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  if (!gamaReq.data || !itemsReq.data) {
    return <div className="bc-screen-center loading">載入加碼多多探險隊資料中…</div>;
  }

  const gData = gamaReq.data;
  const g = save.gamatoto;
  const activeArea = g.activeAreaId !== null ? gData.areas.find((a) => a.id === g.activeAreaId) ?? null : null;
  const remainingMs = g.endsAt !== null ? Math.max(0, g.endsAt - nowMs) : 0;
  const isFinished = activeArea !== null && remainingMs <= 0;
  const nextLvXp = gData.levelXp[g.level - 1] ?? gData.levelXp[gData.levelXp.length - 1] ?? 1000;
  const helperCount = Math.max(0, Math.min(g.helpers, 10));

  const dispatch = (area: GamatotoAreaDef, hours: 1 | 3 | 6) => {
    const res = startGamatotoExpeditionInSave(save, area, hours, Date.now());
    if (!res.ok) {
      flash(res.error ?? '無法派遣');
      return;
    }
    onUpdateSave(() => res.next);
    flash(`已派遣加碼多多前往「${area.name}」（${hours} 小時）！`);
  };

  const claim = (instant: boolean) => {
    const res = claimGamatotoExpeditionInSave(save, gData, Date.now(), instant);
    if (!res.ok || !res.report) {
      flash(res.error ?? '尚未完成探險');
      return;
    }
    onUpdateSave(() => res.next);
    setReport(res.report);
  };

  const spendCatamin = (cid: 55 | 56 | 57) => {
    const res = useCataminForGamatotoInSave(save, cid, Date.now());
    if (!res.ok) {
      flash(res.error ?? '無法使用喵力達');
      return;
    }
    onUpdateSave(() => res.next);
    const nm = itemById.get(cid)?.name ?? `喵力達${CATAMIN_ROWS.find((r) => r.id === cid)?.letter ?? ''}`;
    if (res.finishedNow) {
      flash('探險隊提前歸來！');
    } else {
      const hrs = res.reducedHours ?? CATAMIN_GAMATOTO_HOURS[cid];
      flash(`已使用${nm}，探險剩餘時間縮短 ${hrs} 小時`);
    }
  };

  return (
    <div className="ponos-gamatoto-root real-1to1">
      {/* Official Hanging Wooden Sign (64_gamatoto_full.png!) + Top-Right Status Pill */}
      <div className="gama-real-header">
        <div className="gama-wood-plaque">加碼多多探險隊</div>
        <div className="gama-status-pills">
          <span className="gama-wood-chip">Lv.{g.level}</span>
          <span className="gama-wood-chip">隊員 {g.helpers}/10（+{g.helpers * 8}%）</span>
          <span className="gama-wood-chip">
            EXP {g.xp.toLocaleString()} / {nextLvXp.toLocaleString()}
          </span>
        </div>
      </div>

      {toast ? <div className="bc-toast">{toast}</div> : null}

      <div className="gama-real-body">
        {/* Gamatoto Camp Hero Strip: official captain sprite + recruited helper cats + camp status */}
        <div className="gama-camp-hero">
          <div
            className="gama-sprite-box"
            title="加碼多多隊長"
            style={{
              width: 85,
              height: 84,
              backgroundImage: 'url(/assets/ui/gamatoto_001.png)',
              backgroundSize: '128px 128px',
            }}
          />
          <div>
            <div className="camp-title">加碼多多隊長</div>
            <div className="camp-sub">
              {activeArea ? `探險中：${activeArea.name}` : '待機中：選擇探險地點派遣'}
            </div>
            <div className="camp-sub">
              {activeArea
                ? isFinished
                  ? '探險隊已經平安歸來，等待領取成果！'
                  : `距離歸來剩餘：${formatRemaining(remainingMs)}`
                : '派遣隊長與隊員外出探險，可帶回貓罐頭與道具！'}
            </div>
          </div>
          <div className="gama-camp-helpers" style={{ overflow: 'visible' }}>
            <span className="camp-sub">隊員 {helperCount}/10</span>
            {helperCount === 0 ? (
              <span className="camp-sub">尚無隊員，完成探險有機會招募！</span>
            ) : (
              Array.from({ length: helperCount }).map((_, i) => (
                <div
                  key={`helper-${i}`}
                  className="gama-sprite-box"
                  title={`探險隊員 ${i + 1}`}
                  style={{
                    position: 'relative',
                    backgroundImage: `url(${MEMBER_HEAD_SHEET})`,
                    backgroundSize: MEMBER_HEAD_SIZE,
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: -5,
                      width: 67,
                      height: 33,
                      backgroundImage: `url(${MEMBER_HAT_SHEETS[i % MEMBER_HAT_SHEETS.length]})`,
                      backgroundPosition: MEMBER_HAT_POS,
                      backgroundSize: MEMBER_HAT_SIZE,
                      backgroundRepeat: 'no-repeat',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              ))
            )}
          </div>
        </div>

        {activeArea ? (
          <div className="bc-gama-active-banner real-1to1" style={{ flexWrap: 'wrap', rowGap: 10 }}>
            <div>
              <b>正在探險：{activeArea.name}（{g.durationHours} 小時行程）</b>
              <div className="bc-gama-timer">
                {isFinished ? '探險隊已經平安歸來！快來領取戰利品！' : `距離歸來剩餘：${formatRemaining(remainingMs)}`}
              </div>
            </div>
            <div className="bc-gama-active-actions">
              {isFinished ? (
                <button type="button" className="bc-gold-btn" onClick={() => claim(false)}>
                  領取探險成果
                </button>
              ) : save.sandboxMode ? (
                <button type="button" className="bc-gold-btn" onClick={() => claim(true)}>
                  沙盒立即完成
                </button>
              ) : null}
            </div>

            {!isFinished ? (
              <div className="gama-catamin-bar" style={{ flexBasis: '100%', margin: 0 }}>
                {CATAMIN_ROWS.map((row) => {
                  const it = itemById.get(row.id);
                  const stock = save.items[row.id] ?? 0;
                  const hrs = CATAMIN_GAMATOTO_HOURS[row.id];
                  const closed = !save.sandboxMode && stock < 1;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      className="catamin-btn"
                      disabled={closed}
                      onClick={() => spendCatamin(row.id)}
                      title={`使用${it?.name ?? `喵力達${row.letter}`}，探險剩餘時間縮短 ${hrs} 小時`}
                    >
                      {it?.icon ? <ItemIcon src={it.icon} alt={it?.name ?? ''} size={30} /> : null}
                      <span>{it?.name ?? `喵力達${row.letter}`}</span>
                      <span className="catamin-stock">×{stock}</span>
                      <span className="catamin-hours">-{hrs}小時</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        {report ? (
          <div className="bc-gama-report real-1to1">
            <div className="bc-gama-report-head">
              <h3>「{report.areaName}」探險報告書</h3>
              <button type="button" className="bc-gold-btn" onClick={() => setReport(null)}>
                關閉
              </button>
            </div>
            <ul className="bc-gama-logs">
              {report.logs.map((l, idx) => (
                <li key={idx}>{l}</li>
              ))}
            </ul>
            <div className="bc-gama-rewards">
              <span className="pill-gold">XP +{report.xpEarned.toLocaleString()}</span>
              <span className="pill-gold">貓罐頭 +{report.catfoodEarned}</span>
              <span className="pill-dark">隊伍經驗 +{report.gamatotoXpEarned}</span>
              {report.leveledUp ? <span className="pill-gold">升級至 Lv.{report.newLevel}！</span> : null}
              {report.helperFound ? <span className="pill-gold">招募到新隊員 +1！</span> : null}
              {report.droppedItems.map((d) => {
                const it = itemById.get(d.itemId);
                return (
                  <span key={d.itemId} className="bc-gama-drop-chip">
                    {it?.icon ? <ItemIcon src={it.icon} alt={it?.name ?? ''} size={20} /> : null}
                    {it?.name ?? `道具 #${d.itemId}`} ×{d.count}
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="bc-gama-grid real-1to1">
          {gData.areas.map((area) => {
            const unlocked = save.sandboxMode || g.level >= area.unlockLevel;
            const busy = activeArea !== null;
            const banner = area.banner ?? `/assets/ui/gama_map_${String(area.id + 1).padStart(2, '0')}.png`;
            return (
              <div key={area.id} className={`bc-gama-card real-1to1 ${unlocked ? '' : 'locked'}`}>
                <div
                  className="gama-zone-banner"
                  style={{ backgroundImage: `url(${banner})`, backgroundPosition: 'center 30%' }}
                  title={`${area.name} 風景區`}
                />
                <div className="bc-gama-card-head">
                  <b>
                    {String(area.id + 1).padStart(2, '0')}. {area.name}
                  </b>
                  <span className="lv-tag">
                    {unlocked ? `隊伍EXP +${area.gamatotoXp}` : `需 Lv.${area.unlockLevel}`}
                  </span>
                </div>
                <div className="bc-gama-drops-preview">
                  <span>可尋獲：</span>
                  <span className="bc-gama-drop-mini">貓罐頭</span>
                  {area.dropItemIds
                    .filter((id) => id !== 22)
                    .map((iid) => {
                      const it = itemById.get(iid);
                      return (
                        <span key={iid} className="bc-gama-drop-mini" title={it?.name ?? ''}>
                          {it?.icon ? <ItemIcon src={it.icon} alt={it?.name ?? ''} size={18} /> : null}
                          {it?.name ?? `#${iid}`}
                        </span>
                      );
                    })}
                </div>
                <div className="bc-gama-dispatch-row">
                  {([1, 3, 6] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      className="bc-gold-btn"
                      disabled={!unlocked || busy}
                      onClick={() => dispatch(area, h)}
                    >
                      派遣 {h}h
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Authentic Brown Zigzag Soil Edge + Official Bottom Wood Bar (64_gamatoto_full.png!) */}
      <div className="gama-soil-zigzag" aria-hidden="true" />
      <PonosBottomBar save={save} onBack={onBack} backTitle="返回貓咪基地" />
    </div>
  );
}
