import { useEffect, useMemo, useRef, useState } from 'react';
import { drawAnimFrame, evaluatePose, loadAnimByKey, type LoadedAnimBundle } from '../engine/anim';
import type { SaveData } from '../game/saveStore';
import type { CombatAbilities, Enemy, GameItemDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { UnitIcon } from './ponos/UnitIcon';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  initialTab?: 'cats' | 'enemies';
  onBack: () => void;
}

const GUIDE_PAGE_SIZE = 60;

/** Live skeletal preview canvas: 380x220, ground line 24px above the bottom edge. */
const PREVIEW_W = 380;
const PREVIEW_H = 220;
const PREVIEW_GROUND_Y = PREVIEW_H - 24;
const FIT_TARGET_W = 320;
const FIT_TARGET_H = 160;

const RARITY_LABELS: Record<string, string> = {
  all: '全部',
  jp_only: '日服限定',
  normal: '基本',
  special: 'EX',
  rare: '稀有',
  super_rare: '激稀有',
  uber_rare: '超激稀有',
  legend_rare: '傳說稀有',
};

const FORM_LETTERS = ['f', 'c', 's', 'u'];

const TRAIT_DISPLAY_TW: Record<string, string> = {
  红: '紅色',
  黑: '黑色',
  浮: '漂浮',
  天: '天使',
  钢: '鋼鐵',
  僵尸: '不死生物',
  异星: '異星戰士',
  '异星(星)': '異星(星)',
  古代: '古代種',
  魔: '惡魔',
  恶魔: '惡魔',
  无: '無屬性',
  白: '無屬性',
  无属性: '無屬性',
  超兽: '超獸',
  超生命体: '超生命體',
  超贤者: '超賢者',
  怪人: '怪人',
  魔女: '魔女',
  使徒: '使徒',
};

function displayTrait(tr: string): string {
  return TRAIT_DISPLAY_TW[tr] ?? tr;
}

function displayEnemyName(e: Enemy): string {
  if (!e.name) return `敵人 #${e.id}`;
  if (e.name.trim() === 'ダミー') {
    if ((e.speed ?? 1) === 0 && (e.damage ?? 0) >= 999999) return '道場木樁（底座）';
    return `特殊敵人 #${e.id}`;
  }
  return e.name;
}

function framesToSec(f: number): string {
  const s = f / 30;
  return Number.isInteger(s) ? `${s}s` : `${s.toFixed(1)}s`;
}

interface AbilityBadge {
  label: string;
  kind: 'offense' | 'cc' | 'defense' | 'immune';
}

function formatAbilityBadges(ab?: CombatAbilities | null): AbilityBadge[] {
  if (!ab) return [];
  const out: AbilityBadge[] = [];
  if (ab.strong) out.push({ label: '善於攻擊', kind: 'offense' });
  if (ab.massiveDamage) out.push({ label: '超大傷害', kind: 'offense' });
  if (ab.insaneDamage) out.push({ label: '極度傷害', kind: 'offense' });
  if (ab.resistant) out.push({ label: '很耐打', kind: 'defense' });
  if (ab.insanelyTough) out.push({ label: '極度耐打', kind: 'defense' });
  if (ab.attacksOnly) out.push({ label: '只能攻擊對象', kind: 'offense' });
  if (ab.extraMoney) out.push({ label: '擊倒金錢×2', kind: 'offense' });
  if (ab.baseDestroyer) out.push({ label: '善於攻城×4', kind: 'offense' });
  if (ab.metal) out.push({ label: '鋼鐵化', kind: 'defense' });
  if (ab.zombieKiller) out.push({ label: '不死殺手', kind: 'offense' });
  if (ab.soulstrike) out.push({ label: '擊魂', kind: 'offense' });
  if (ab.waveBlocker) out.push({ label: '波動抵銷', kind: 'defense' });
  if (ab.counterSurge) out.push({ label: '烈波反擊', kind: 'offense' });
  if (ab.conjure) out.push({ label: '精靈召喚', kind: 'offense' });
  if (ab.metalKiller) out.push({ label: `鋼鐵殺手 ${ab.metalKiller}%`, kind: 'offense' });
  if (ab.behemothSlayer) out.push({ label: '超獸特效', kind: 'offense' });
  if (ab.colossusSlayer) out.push({ label: '超生命體特效', kind: 'offense' });
  if (ab.sageSlayer) out.push({ label: '超賢者特效', kind: 'offense' });
  if (ab.villainSlayer) out.push({ label: '怪人特效', kind: 'offense' });
  if (ab.witchKiller) out.push({ label: '終結魔女', kind: 'offense' });
  if (ab.evaKiller) out.push({ label: '終結使徒', kind: 'offense' });
  if (ab.crit) out.push({ label: `會心一擊 ${ab.crit.prob}%`, kind: 'offense' });
  if (ab.savageBlow) out.push({ label: `渾身一擊 ${ab.savageBlow.prob}% (+${ab.savageBlow.multiplier}%)`, kind: 'offense' });
  if (ab.strengthen) out.push({ label: `血≤${ab.strengthen.hpPercent}% 攻+${ab.strengthen.multiplier}%`, kind: 'offense' });
  if (ab.wave) out.push({ label: `${ab.wave.isMini ? '小波動' : '波動'} Lv.${ab.wave.level} (${ab.wave.prob}%)`, kind: 'offense' });
  if (ab.surge) out.push({ label: `${ab.surge.isMini ? '小烈波' : '烈波'} Lv.${ab.surge.level} (${ab.surge.prob}%)`, kind: 'offense' });
  if (ab.deathSurge) out.push({ label: `死後烈波 Lv.${ab.deathSurge.level} (${ab.deathSurge.prob}%)`, kind: 'offense' });
  if (ab.explosion) out.push({ label: `爆波 ${ab.explosion.prob}%`, kind: 'offense' });
  if (ab.barrierBreaker) out.push({ label: `破盾 ${ab.barrierBreaker.prob}%`, kind: 'offense' });
  if (ab.shieldPierce) out.push({ label: `惡魔盾破壞 ${ab.shieldPierce.prob}%`, kind: 'offense' });
  if (ab.knockback) out.push({ label: `打飛 ${ab.knockback.prob}%`, kind: 'cc' });
  if (ab.freeze) out.push({ label: `動作停止 ${ab.freeze.prob}% (${framesToSec(ab.freeze.duration)})`, kind: 'cc' });
  if (ab.slow) out.push({ label: `動作變慢 ${ab.slow.prob}% (${framesToSec(ab.slow.duration)})`, kind: 'cc' });
  if (ab.weaken) out.push({ label: `降攻 ${ab.weaken.prob}% (至${ab.weaken.multiplier}%, ${framesToSec(ab.weaken.duration)})`, kind: 'cc' });
  if (ab.curse) out.push({ label: `古代詛咒 ${ab.curse.prob}% (${framesToSec(ab.curse.duration)})`, kind: 'cc' });
  if (ab.warp) out.push({ label: `傳送 ${ab.warp.prob}% (${framesToSec(ab.warp.duration)})`, kind: 'cc' });
  if (ab.toxic) out.push({ label: `毒擊 ${ab.toxic.prob}% (-${ab.toxic.hpPercent}% HP)`, kind: 'cc' });
  if (ab.survive) out.push({ label: `死前存活 ${ab.survive.prob}%`, kind: 'defense' });
  if (ab.dodge) out.push({ label: `閃避 ${ab.dodge.prob}% (${framesToSec(ab.dodge.duration)})`, kind: 'defense' });
  if (ab.behemothDodge) out.push({ label: `對超獸閃避 ${ab.behemothDodge.prob}%`, kind: 'defense' });
  if (ab.barrier) out.push({ label: `宇宙護盾 ${ab.barrier.hp.toLocaleString()}`, kind: 'defense' });
  if (ab.shield) out.push({ label: `惡魔盾 ${ab.shield.hp.toLocaleString()}${ab.shield.regenPercent > 0 ? ` (KB回復${ab.shield.regenPercent}%)` : ''}`, kind: 'defense' });
  if (ab.burrow) out.push({ label: `鑽地 ${ab.burrow.count < 0 ? '無限次' : `${ab.burrow.count}次`} (距離${ab.burrow.distance})`, kind: 'defense' });
  if (ab.revive) out.push({ label: `復活 ${ab.revive.count < 0 ? '無限次' : `${ab.revive.count}次`} (${ab.revive.hpPercent}% HP)`, kind: 'defense' });
  if (ab.waveImmunity) out.push({ label: '波動無效', kind: 'immune' });
  if (ab.surgeImmunity) out.push({ label: '烈波無效', kind: 'immune' });
  if (ab.explosionImmunity) out.push({ label: '爆波無效', kind: 'immune' });
  if (ab.knockbackImmunity) out.push({ label: '打飛無效', kind: 'immune' });
  if (ab.freezeImmunity) out.push({ label: '動作停止無效', kind: 'immune' });
  if (ab.slowImmunity) out.push({ label: '動作變慢無效', kind: 'immune' });
  if (ab.weakenImmunity) out.push({ label: '降攻無效', kind: 'immune' });
  if (ab.curseImmunity) out.push({ label: '詛咒無效', kind: 'immune' });
  if (ab.warpBlocker) out.push({ label: '傳送無效', kind: 'immune' });
  if (ab.toxicImmunity) out.push({ label: '毒擊無效', kind: 'immune' });
  return out;
}

export function GuideScreen({ save, initialTab = 'cats', onBack }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const enemiesReq = useJson<Enemy[]>('/data/enemies.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');

  const [tab, setTab] = useState<'cats' | 'enemies'>(initialTab);
  const [rarity, setRarity] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [selectedCatId, setSelectedCatId] = useState<number>(0);
  const [selectedFormIdx, setSelectedFormIdx] = useState<number>(0);
  const [selectedEnemyId, setSelectedEnemyId] = useState<number>(0);
  const [animId, setAnimId] = useState<'00' | '01' | '02' | '03'>('00');

  useEffect(() => {
    setTab(initialTab);
    setPage(0);
  }, [initialTab]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loaded, setLoaded] = useState<LoadedAnimBundle | null>(null);

  const ownedSet = useMemo(() => new Set(save.unlockedAssetIds), [save.unlockedAssetIds]);
  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const filteredCats = useMemo(() => {
    const list = unitsReq.data ?? [];
    const q = query.trim().toLowerCase();
    return list.filter((u) => {
      if (rarity === 'jp_only') {
        if (!u.jpOnly) return false;
      } else if (rarity !== 'all' && u.rarity !== rarity) {
        return false;
      }
      if (ownedOnly && !ownedSet.has(u.assetId)) return false;
      if (!q) return true;
      return (
        String(u.assetId).includes(q) ||
        u.forms.some(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            (f.description ?? '').toLowerCase().includes(q) ||
            f.targets.some((t) => t.toLowerCase().includes(q) || displayTrait(t).toLowerCase().includes(q)),
        )
      );
    });
  }, [unitsReq.data, rarity, ownedOnly, ownedSet, query]);

  const filteredEnemies = useMemo(() => {
    const list = enemiesReq.data ?? [];
    const q = query.trim().toLowerCase();
    return list.filter((e) => {
      if (!q) return true;
      return (
        String(e.id).includes(q) ||
        e.name.toLowerCase().includes(q) ||
        (e.description ?? '').toLowerCase().includes(q) ||
        e.traits.some((t) => t.toLowerCase().includes(q) || displayTrait(t).toLowerCase().includes(q))
      );
    });
  }, [enemiesReq.data, query]);

  const selectedCat = useMemo(
    () => (unitsReq.data ?? []).find((u) => u.assetId === selectedCatId) ?? unitsReq.data?.[0] ?? null,
    [unitsReq.data, selectedCatId],
  );
  const selectedEnemy = useMemo(
    () => (enemiesReq.data ?? []).find((e) => e.id === selectedEnemyId) ?? enemiesReq.data?.[0] ?? null,
    [enemiesReq.data, selectedEnemyId],
  );

  const activeAnimKey = useMemo(() => {
    if (tab === 'cats' && selectedCat) {
      const fi = Math.min(selectedFormIdx, selectedCat.forms.length - 1);
      const letter = FORM_LETTERS[fi] ?? 'f';
      return `cat_${String(selectedCat.assetId).padStart(3, '0')}_${letter}`;
    }
    if (tab === 'enemies' && selectedEnemy) {
      return `enemy_${String(selectedEnemy.id).padStart(3, '0')}_e`;
    }
    return null;
  }, [tab, selectedCat, selectedFormIdx, selectedEnemy]);

  // Load 2D skeletal animation bundle on selection change
  useEffect(() => {
    let alive = true;
    setLoaded(null);
    if (!activeAnimKey) return;
    void loadAnimByKey(activeAnimKey)
      .then((bundle) => {
        if (alive) setLoaded(bundle);
      })
      .catch(() => {
        if (alive) setLoaded(null);
      });
    return () => {
      alive = false;
    };
  }, [activeAnimKey]);

  const previewAnim = loaded
    ? (loaded.bundle.anims[animId] ?? loaded.bundle.anims['00'] ?? Object.values(loaded.bundle.anims)[0] ?? null)
    : null;

  /**
   * Auto-fit the WHOLE animated pose inside the 380x220 preview.
   *
   * renderer.ts draws each cut with its pivot at the bone origin:
   *   drawImage(..., -part.pivX, -part.pivY, cut.w, cut.h)
   * inside ctx.transform(a, b, c, d, tx, ty). So the four local corners are
   * (-pivX, -pivY) .. (cut.w - pivX, cut.h - pivY). Sampling frames 0/25/50/75/100%
   * of the loop gives a stable union bbox, then we scale it down to 320x160 and
   * anchor its lowest point on the ground line. Tiny Basic Cat and massive
   * Ubers/enemies therefore stand cleanly centred and are never clipped.
   */
  const previewFit = useMemo(() => {
    if (!loaded) {
      return { scale: 0.95, x: PREVIEW_W * 0.5, y: PREVIEW_GROUND_Y };
    }
    const anim = previewAnim;
    const dur = anim ? Math.max(1, anim.duration) : 1;
    const sampleFrames = Array.from(
      new Set([
        0,
        Math.floor(dur * 0.25),
        Math.floor(dur * 0.5),
        Math.floor(dur * 0.75),
        Math.floor(dur),
      ]),
    );

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const f of sampleFrames) {
      for (const part of evaluatePose(loaded.bundle, anim, f)) {
        const cut = loaded.bundle.cuts[part.imgcut];
        if (!cut || cut.w <= 0 || cut.h <= 0) continue;
        const left = -part.pivX;
        const top = -part.pivY;
        const right = left + cut.w;
        const bottom = top + cut.h;
        const [a, b, c, d, tx, ty] = part.matrix;
        const corners: [number, number][] = [
          [left, top],
          [right, top],
          [left, bottom],
          [right, bottom],
        ];
        for (const [px, py] of corners) {
          const wx = a * px + c * py + tx;
          const wy = b * px + d * py + ty;
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
        }
      }
    }

    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return { scale: 0.95, x: PREVIEW_W * 0.5, y: PREVIEW_GROUND_Y };
    }

    const boxW = Math.max(1, maxX - minX);
    const boxH = Math.max(1, maxY - minY);
    const scale = Math.max(0.25, Math.min(1.35, Math.min(FIT_TARGET_W / boxW, FIT_TARGET_H / boxH)));
    return {
      scale,
      x: PREVIEW_W * 0.5 - ((minX + maxX) * 0.5) * scale,
      y: PREVIEW_GROUND_Y - maxY * scale,
    };
  }, [loaded, previewAnim]);

  // 30fps live skeletal animation preview loop
  useEffect(() => {
    let raf = 0;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      if (now - last >= 33) {
        last = now;
        frame++;
      }
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          // Ground grid aligned with the computed foot line
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
          ctx.beginPath();
          ctx.moveTo(0, PREVIEW_GROUND_Y);
          ctx.lineTo(canvas.width, PREVIEW_GROUND_Y);
          ctx.stroke();

          if (loaded) {
            const anim = loaded.bundle.anims[animId] ?? loaded.bundle.anims['00'] ?? Object.values(loaded.bundle.anims)[0] ?? null;
            const dur = anim ? Math.max(1, anim.duration) : 1;
            drawAnimFrame(ctx, loaded, anim, frame % (dur + 1), {
              x: previewFit.x,
              y: previewFit.y,
              scale: previewFit.scale,
              flipX: false,
            });
          } else {
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 13px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('載入原版 2D 骨骼動畫中…', canvas.width / 2, canvas.height / 2);
          }
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [animId, loaded, previewFit]);

  if (!unitsReq.data || !enemiesReq.data) {
    return <div className="bc-screen-center loading">載入原版貓咪與敵人圖鑑中…</div>;
  }

  const catForm = selectedCat ? selectedCat.forms[Math.min(selectedFormIdx, selectedCat.forms.length - 1)] : null;
  const totalListCount = tab === 'cats' ? filteredCats.length : filteredEnemies.length;
  const pageCount = Math.max(1, Math.ceil(totalListCount / GUIDE_PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageStart = safePage * GUIDE_PAGE_SIZE;
  const pageCats = filteredCats.slice(pageStart, pageStart + GUIDE_PAGE_SIZE);
  const pageEnemies = filteredEnemies.slice(pageStart, pageStart + GUIDE_PAGE_SIZE);

  return (
    <div className="bc-ponos-page bc-guide-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-upgrade-tabs">
          <button
            type="button"
            className={tab === 'cats' ? 'active' : ''}
            onClick={() => {
              setTab('cats');
              setPage(0);
            }}
          >
            貓咪圖鑑 ({unitsReq.data.length})
          </button>
          <button
            type="button"
            className={tab === 'enemies' ? 'active' : ''}
            onClick={() => {
              setTab('enemies');
              setPage(0);
            }}
          >
            敵人圖鑑 ({enemiesReq.data.length})
          </button>
        </div>

        <input
          type="search"
          className="bc-guide-search"
          placeholder={tab === 'cats' ? '搜尋貓咪名稱/說明/編號…' : '搜尋敵人名稱/屬性/說明…'}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
      </div>

      {tab === 'cats' ? (
        <div className="bc-guide-filter-row">
          {Object.entries(RARITY_LABELS).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`bc-crown-btn ${rarity === k ? 'active' : ''}`}
              onClick={() => {
                setRarity(k);
                setPage(0);
              }}
            >
              {label}
            </button>
          ))}
          <label className="bc-guide-owned-chk">
            <input
              type="checkbox"
              checked={ownedOnly}
              onChange={(e) => {
                setOwnedOnly(e.target.checked);
                setPage(0);
              }}
            />
            僅顯示已持有 ({ownedSet.size})
          </label>
        </div>
      ) : null}

      <div className="bc-guide-split">
        {/* Left: Paginated Full Catalog Grid (all 882 cats / 792 enemies accessible!) */}
        <div className="bc-guide-list-col">
          <div className="bc-guide-pager">
            <span>
              共 {totalListCount} 筆 · 第 {safePage + 1}/{pageCount} 頁
            </span>
            <div className="bc-guide-pager-btns">
              <button
                type="button"
                disabled={safePage <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                ◀ 上一頁
              </button>
              <button
                type="button"
                disabled={safePage >= pageCount - 1}
                onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              >
                下一頁 ▶
              </button>
            </div>
          </div>
          <div className="bc-guide-list">
            {tab === 'cats'
              ? pageCats.map((u) => {
                  const owned = ownedSet.has(u.assetId);
                  const f0 = u.forms[0];
                  return (
                    <button
                      key={u.assetId}
                      type="button"
                      className={`bc-guide-item ${selectedCat?.assetId === u.assetId ? 'active' : ''} ${owned ? 'owned' : ''}`}
                      onClick={() => {
                        setSelectedCatId(u.assetId);
                        setSelectedFormIdx(0);
                      }}
                    >
                      {f0?.icon || u.icon ? <UnitIcon src={f0?.icon || u.icon} alt={f0?.name ?? ''} width={52} height={40} /> : <span>#{u.assetId}</span>}
                      <div className="bc-guide-item-meta">
                        <b>{f0?.name ?? `#${u.assetId}`}</b>
                        <span>
                          #{String(u.assetId).padStart(3, '0')} · {RARITY_LABELS[u.rarity] ?? u.rarity}
                          {u.jpOnly ? ' · JP' : ''}
                        </span>
                      </div>
                    </button>
                  );
                })
              : pageEnemies.map((e) => {
                  // Enemy entries currently ship no icon, but tolerate one if the data ever adds it.
                  const eIcon = (e as Enemy & { icon?: string | null }).icon ?? null;
                  return (
                    <button
                      key={e.id}
                      type="button"
                      className={`bc-guide-item ${selectedEnemy?.id === e.id ? 'active' : ''}`}
                      onClick={() => setSelectedEnemyId(e.id)}
                    >
                      {eIcon ? (
                        <UnitIcon src={eIcon} alt={e.name} width={52} height={40} />
                      ) : (
                        <div className="bc-guide-enemy-badge">#{String(e.id).padStart(3, '0')}</div>
                      )}
                      <div className="bc-guide-item-meta">
                        <b>{displayEnemyName(e)}</b>
                        <span>{e.traits.length > 0 ? e.traits.map(displayTrait).join(' / ') : '無屬性'}</span>
                      </div>
                    </button>
                  );
                })}
          </div>
        </div>

        {/* Right: Live 2D Skeletal Animation + Full Stats & TW Description */}
        <div className="bc-guide-detail">
          <div className="bc-guide-canvas-wrap">
            <canvas ref={canvasRef} width={380} height={220} className="bc-guide-canvas" />
            <div className="bc-guide-anim-btns">
              {(
                [
                  ['00', '行走'],
                  ['01', '待機'],
                  ['02', '攻擊'],
                  ['03', '擊退'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`bc-crown-btn ${animId === id ? 'active' : ''}`}
                  onClick={() => setAnimId(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'cats' && selectedCat && catForm ? (
            <div className="bc-guide-info">
              <div className="bc-guide-head-row">
                <h2>{catForm.name}</h2>
                <div className="bc-guide-form-tabs">
                  {selectedCat.forms.map((f, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`bc-crown-btn ${selectedFormIdx === idx ? 'active' : ''}`}
                      onClick={() => setSelectedFormIdx(idx)}
                    >
                      {idx === 0 ? '一階' : idx === 1 ? '二階' : idx === 2 ? '三階' : '四階'} ({f.name})
                    </button>
                  ))}
                </div>
              </div>
              <p className="bc-guide-flavor">{catForm.description || '（無繁中介紹文案）'}</p>

              <div className="bc-guide-stats">
                <span>基礎 HP：{catForm.hp?.toLocaleString() ?? '—'}</span>
                <span>
                  基礎 ATK：
                  {catForm.attacks && catForm.attacks.length > 1
                    ? `${catForm.attacks.reduce((s, a) => s + a.damage, 0).toLocaleString()} (${catForm.attacks.length}段)`
                    : (catForm.damage?.toLocaleString() ?? '—')}
                </span>
                <span>射程：{catForm.range}</span>
                <span>移速：{catForm.speed}</span>
                <span>擊退：{catForm.kbs}</span>
                <span>費用：{catForm.cost}元</span>
                <span>
                  攻擊範圍：{catForm.areaAttack ? '範圍攻擊' : '單體攻擊'}
                  {catForm.attacks?.some((a) => a.longDistance) ? ' · 遠方/全方位' : ''}
                </span>
                <span>再生產：{catForm.cooldownSeconds ?? 2}s</span>
              </div>

              {catForm.targets.length > 0 ? (
                <div className="bc-guide-tags">針對屬性：{catForm.targets.map(displayTrait).join(' / ')}</div>
              ) : null}

              {(() => {
                const badges = formatAbilityBadges(catForm.combatAbilities);
                return badges.length > 0 ? (
                  <div className="bc-guide-ability-chips">
                    {badges.map((b, i) => (
                      <span key={`${b.label}-${i}`} className={`bc-guide-ab-chip ${b.kind}`}>
                        {b.label}
                      </span>
                    ))}
                  </div>
                ) : null;
              })()}

              {selectedCat.trueFormEvolve ? (
                <div className="bc-guide-tf-box">
                  <b>三階貓薄荷配方（Lv.{selectedCat.trueFormEvolve.reqLevel} · XP {selectedCat.trueFormEvolve.xp.toLocaleString()}）：</b>
                  <div className="bc-ototo-recipe-mats">
                    {selectedCat.trueFormEvolve.materials.map((m) => {
                      const it = itemById.get(m.itemId);
                      return (
                        <span key={m.itemId} className="mat-pill ok">
                          {it?.icon ? <img src={it.icon} alt="" /> : null}
                          {it?.name ?? `#${m.itemId}`} ×{m.count}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {selectedCat.ultraFormEvolve ? (
                <div className="bc-guide-tf-box ultra">
                  <b>四階終極進化配方（Lv.{selectedCat.ultraFormEvolve.reqLevel} · XP {selectedCat.ultraFormEvolve.xp.toLocaleString()}）：</b>
                  <div className="bc-ototo-recipe-mats">
                    {selectedCat.ultraFormEvolve.materials.map((m) => {
                      const it = itemById.get(m.itemId);
                      return (
                        <span key={m.itemId} className="mat-pill ok">
                          {it?.icon ? <img src={it.icon} alt="" /> : null}
                          {it?.name ?? `#${m.itemId}`} ×{m.count}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'enemies' && selectedEnemy ? (
            <div className="bc-guide-info">
              <h2>
                #{String(selectedEnemy.id).padStart(3, '0')} {displayEnemyName(selectedEnemy)}
              </h2>
              <p className="bc-guide-flavor">{selectedEnemy.description || '（此敵人無圖鑑介紹）'}</p>
              <div className="bc-guide-stats">
                <span>基礎 HP：{selectedEnemy.hp?.toLocaleString() ?? '—'}</span>
                <span>
                  基礎 ATK：
                  {selectedEnemy.attacks && selectedEnemy.attacks.length > 1
                    ? `${selectedEnemy.attacks.reduce((s, a) => s + a.damage, 0).toLocaleString()} (${selectedEnemy.attacks.length}段)`
                    : (selectedEnemy.damage?.toLocaleString() ?? '—')}
                </span>
                <span>射程：{selectedEnemy.range}</span>
                <span>移速：{selectedEnemy.speed}</span>
                <span>擊退：{selectedEnemy.kbs}</span>
                <span>擊殺賞金：{selectedEnemy.money}元</span>
                <span>
                  攻擊範圍：{selectedEnemy.areaAttack ? '範圍攻擊' : '單體攻擊'}
                  {selectedEnemy.attacks?.some((a) => a.longDistance) ? ' · 遠方/全方位' : ''}
                </span>
                <span>屬性：{selectedEnemy.traits.length > 0 ? selectedEnemy.traits.map(displayTrait).join(' / ') : '無屬性'}</span>
              </div>
              {(() => {
                const badges = formatAbilityBadges(selectedEnemy.combatAbilities);
                return badges.length > 0 ? (
                  <div className="bc-guide-ability-chips">
                    {badges.map((b, i) => (
                      <span key={`${b.label}-${i}`} className={`bc-guide-ab-chip ${b.kind}`}>
                        {b.label}
                      </span>
                    ))}
                  </div>
                ) : null;
              })()}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
