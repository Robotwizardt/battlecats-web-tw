import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BgGradient, EoCChapterData } from '../engine/battle';
import { soundManager } from '../engine/audio/soundManager';
import {
  apiAdminCreateStage,
  apiAdminCreateUser,
  apiAdminDeleteStage,
  ADMIN_DB_BACKUP_URL,
  apiAdminAuditLogs,
  apiAdminDeleteUser,
  type AdminAuditLogRow,
  apiAdminGetUserSave,
  apiAdminListStages,
  apiAdminListUsersDetailed,
  apiAdminLogoutAllUser,
  apiAdminResetUserPassword,
  apiAdminSetUserRole,
  apiAdminUpdateStage,
  apiAdminUpdateUserSave,
  createBlankCustomStageDraft,
  type CustomStageUpsertPayload,
} from '../game/adminApi';
import type { AdminUserRow, AuthUser, UserRole } from '../game/authStore';
import {
  TECH_META,
  computeUserRank,
  createDefaultSave,
  createSandboxSave,
  normalizeSave,
  type SaveData,
} from '../game/saveStore';
import type {
  ArchiveStageDef,
  CustomStageRecord,
  Enemy,
  GameItemDef,
  SolSubChapterDef,
  StageDef,
  StageRestriction,
  StageWave,
  Unit,
} from '../game/types';
import { useJson } from '../game/useJson';
import { ItemIcon } from './ponos/ItemIcon';
import { UnitIcon } from './ponos/UnitIcon';
import './admin.css';

export interface AdminConsoleProps {
  currentUser: AuthUser;
  onBack: () => void;
  onOpenDevTab: (tab: 'data' | 'atlas' | 'anim') => void;
  onTestPlayStage: (stage: ArchiveStageDef) => void;
  onOwnSaveUpdated: (nextSave: SaveData, updatedAt: number) => void;
}

type AdminTab = 'stages' | 'accounts' | 'ops';
type AccountSubTab = 'basics' | 'items' | 'units' | 'json';
type TimeUnit = 's' | 'f';
type ToastTone = 'ok' | 'err';
type Notify = (message: string, tone?: ToastTone) => void;

const STAGE_SESSION_KEY = 'bc_admin_stage_draft_v1';
const PAGE_SIZE = 24;

const DIFFICULTIES = ['初級', '中級', '上級', '超級', '超激難', '極難', '地獄'] as const;

const BGM_IDS = [
  0, 1, 2, 3, 4, 5, 6, 30, 31, 32, 33, 34, 47, 48, 49, 52, 58, 62, 66, 67, 68, 69, 75, 76, 77, 78,
  79, 80, 81, 82, 87, 88, 89, 91, 97, 98, 99, 100,
] as const;

const STAGE_RARITIES: { bit: number; label: string }[] = [
  { bit: 1, label: '基本' },
  { bit: 2, label: 'EX' },
  { bit: 4, label: '稀有' },
  { bit: 8, label: '激稀有' },
  { bit: 16, label: '超激' },
  { bit: 32, label: '傳說' },
];

const UNIT_RARITIES: { value: string; label: string }[] = [
  { value: 'normal', label: '基本' },
  { value: 'special', label: 'EX' },
  { value: 'rare', label: '稀有' },
  { value: 'super_rare', label: '激稀有' },
  { value: 'uber_rare', label: '超激' },
  { value: 'legend_rare', label: '傳說' },
];

const RARITY_LABEL: Record<string, string> = {
  normal: '基本',
  special: 'EX',
  rare: '稀有',
  super_rare: '激稀有',
  uber_rare: '超激',
  legend_rare: '傳說',
};

interface TraitFilter {
  key: string;
  label: string;
  aliases: string[];
}

const TRAIT_FILTERS: TraitFilter[] = [
  { key: 'all', label: '全部', aliases: [] },
  { key: 'red', label: '紅', aliases: ['红'] },
  { key: 'float', label: '浮', aliases: ['浮'] },
  { key: 'black', label: '黑', aliases: ['黑'] },
  { key: 'metal', label: '鋼', aliases: ['钢'] },
  { key: 'angel', label: '天', aliases: ['天'] },
  { key: 'alien', label: '異星', aliases: ['异星', '异星(星)'] },
  { key: 'zombie', label: '不死', aliases: ['僵尸'] },
  { key: 'ancient', label: '古代', aliases: ['古代'] },
  { key: 'demon', label: '惡魔', aliases: ['魔'] },
  { key: 'none', label: '無', aliases: ['无属性'] },
];

const ITEM_CATEGORY_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'battle', label: '戰鬥道具' },
  { key: 'seed', label: '種子' },
  { key: 'catfruit', label: '貓薄荷' },
  { key: 'catseye', label: '貓眼石' },
  { key: 'catamin', label: '喵力達' },
  { key: 'material', label: '城素材與獸石' },
];

interface StageTemplateEntry {
  category: 'eoc' | 'itf' | 'cotc' | 'sol';
  group: string;
  stage: StageDef;
}

function itemFilterGroup(item: GameItemDef): string {
  if (item.name.includes('獸石') || item.name.includes('獸結晶')) return 'material';
  if (item.name.includes('種子')) return 'seed';
  if (item.category === 'leadership') return 'material';
  return item.category;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function fmtNumber(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toLocaleString('zh-TW');
}

function normalizeWave(raw: unknown, index: number): StageWave {
  const wave = isRecord(raw) ? raw : {};
  const bossType = clampInt(readNumber(wave.bossType, 0), 0, 2);
  return {
    enemyId: clampInt(readNumber(wave.enemyId, 0), 0, Number.MAX_SAFE_INTEGER),
    tUnitRow: clampInt(readNumber(wave.tUnitRow, 2), 0, 99),
    count: clampInt(readNumber(wave.count, 1), 0, 9999),
    startFrame: clampInt(readNumber(wave.startFrame, index * 30), 0, Number.MAX_SAFE_INTEGER),
    minRespawn: clampInt(readNumber(wave.minRespawn, 60), 0, Number.MAX_SAFE_INTEGER),
    maxRespawn: clampInt(readNumber(wave.maxRespawn, 120), 0, Number.MAX_SAFE_INTEGER),
    baseHpPercent: clampInt(readNumber(wave.baseHpPercent, 100), 0, 999),
    zMin: clampInt(readNumber(wave.zMin, 0), 0, 99),
    zMax: clampInt(readNumber(wave.zMax, 9), 0, 99),
    bossType: bossType === 1 || bossType === 2 ? bossType : 0,
    magnification: clampInt(readNumber(wave.magnification, 100), 1, 99999),
    atkMagnification: clampInt(readNumber(wave.atkMagnification, 100), 1, 99999),
    killCount: clampInt(readNumber(wave.killCount, 0), 0, 9999),
  };
}

function normalizeRestriction(raw: unknown): StageRestriction | undefined {
  if (!isRecord(raw)) return undefined;
  const groupId = readNumber(raw.groupId, 0);
  return {
    rarityMask: clampInt(readNumber(raw.rarityMask, 63), 0, 63),
    maxDeploy: clampInt(readNumber(raw.maxDeploy, 0), 0, 999),
    onlyRow1: Boolean(raw.onlyRow1),
    minCost: clampInt(readNumber(raw.minCost, 0), 0, 99999),
    maxCost: clampInt(readNumber(raw.maxCost, 0), 0, 99999),
    ...(groupId > 0 ? { groupId } : {}),
  };
}

function normalizeDraft(raw: unknown): CustomStageUpsertPayload | null {
  if (!isRecord(raw)) return null;
  const stageRaw = isRecord(raw.stage) ? raw.stage : raw;
  if (!Array.isArray(stageRaw.waves)) return null;

  const base = createBlankCustomStageDraft();
  const name = readString(raw.name, readString(stageRaw.name, base.name));
  const code = readString(raw.code, readString(stageRaw.code, base.code ?? ''));
  const dropUnitAssetId = readNumber(stageRaw.dropUnitAssetId, -1);
  const dropItemId = readNumber(stageRaw.dropItemId, -1);
  const dropChance = readNumber(stageRaw.dropChance, -1);

  return {
    name,
    mapName: readString(raw.mapName, base.mapName),
    description: readString(raw.description, readString(stageRaw.description, '')),
    difficulty: readString(raw.difficulty, base.difficulty),
    published: Boolean(raw.published),
    sortOrder: clampInt(readNumber(raw.sortOrder, 0), 0, 999999),
    code,
    stage: {
      id: clampInt(readNumber(stageRaw.id, 0), 0, Number.MAX_SAFE_INTEGER),
      code,
      name,
      energy: clampInt(readNumber(stageRaw.energy, base.stage.energy), 0, 9999),
      width: clampInt(readNumber(stageRaw.width, base.stage.width), 1600, 12000),
      baseHp: clampInt(readNumber(stageRaw.baseHp, base.stage.baseHp), 1, 99999999),
      minSpawnInterval: clampInt(
        readNumber(stageRaw.minSpawnInterval, base.stage.minSpawnInterval),
        0,
        9999,
      ),
      maxSpawnInterval: clampInt(
        readNumber(stageRaw.maxSpawnInterval, base.stage.maxSpawnInterval),
        0,
        9999,
      ),
      bgId: clampInt(readNumber(stageRaw.bgId, 0), 0, 9999),
      maxEnemies: clampInt(readNumber(stageRaw.maxEnemies, base.stage.maxEnemies), 1, 99),
      castleId: clampInt(readNumber(stageRaw.castleId, 0), 0, 9999),
      bgmId: clampInt(readNumber(stageRaw.bgmId, 3), 0, 9999),
      bossBgmHpPercent: clampInt(readNumber(stageRaw.bossBgmHpPercent, 0), 0, 100),
      bossBgmId: clampInt(readNumber(stageRaw.bossBgmId, 4), 0, 9999),
      noContinues: Boolean(stageRaw.noContinues),
      waves: stageRaw.waves.map((wave, index) => normalizeWave(wave, index)),
      restriction: normalizeRestriction(stageRaw.restriction),
      ...(dropUnitAssetId >= 0 ? { dropUnitAssetId } : {}),
      ...(dropItemId >= 0 ? { dropItemId } : {}),
      ...(dropChance >= 0 ? { dropChance } : {}),
      bonusXp: clampInt(readNumber(stageRaw.bonusXp, 0), 0, 99999999),
      dropItemCount: clampInt(readNumber(stageRaw.dropItemCount, 1), 1, 99),
    },
  };
}

function draftToArchive(draft: CustomStageUpsertPayload, editingId: number | null): ArchiveStageDef {
  const code = draft.code?.trim() || draft.stage.code || `custom-${Date.now()}`;
  return {
    ...draft.stage,
    id: editingId ?? draft.stage.id ?? 0,
    code,
    name: draft.name.trim() || '未命名關卡',
    mapName: draft.mapName.trim() || '自訂關卡',
    category: 'custom',
  };
}

interface StoredStageDraft {
  editingId: number | null;
  draft: CustomStageUpsertPayload;
}

function loadStageSession(): StoredStageDraft | null {
  try {
    const raw = window.sessionStorage.getItem(STAGE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    const draft = normalizeDraft(parsed.draft);
    if (!draft) return null;
    return {
      editingId:
        typeof parsed.editingId === 'number' && Number.isFinite(parsed.editingId)
          ? parsed.editingId
          : null,
      draft,
    };
  } catch {
    return null;
  }
}

function saveStageSession(editingId: number | null, draft: CustomStageUpsertPayload): void {
  try {
    window.sessionStorage.setItem(STAGE_SESSION_KEY, JSON.stringify({ editingId, draft }));
  } catch {
    // Session storage can be unavailable in hardened/private contexts; preview still works.
  }
}

function recordToDraft(record: CustomStageRecord): CustomStageUpsertPayload | null {
  return normalizeDraft(record);
}

function bgColor(color: [number, number, number]): string {
  return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy textarea path.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function downloadJson(filename: string, text: string): void {
  try {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Download is a convenience; the JSON is still copied to the clipboard by the caller.
  }
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function AdminModal({
  title,
  onClose,
  children,
  width = 620,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  return (
    <div
      className="bc-admin-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="bc-admin-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width }}
      >
        <div className="bc-admin-modal-head">
          <h3>{title}</h3>
          <button type="button" className="bc-admin-icon-btn" onClick={onClose} aria-label="關閉">
            ×
          </button>
        </div>
        <div className="bc-admin-modal-body">{children}</div>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  className = '',
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`bc-admin-field ${className}`}>
      <span className="bc-admin-label">
        {label}
        {hint ? <em>{hint}</em> : null}
      </span>
      {children}
    </div>
  );
}

function NumberControl({
  label,
  value,
  onChange,
  min = 0,
  max = 999999999,
  quick = [],
  suffix,
  hint,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  quick?: number[];
  suffix?: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <div className={`bc-admin-control ${disabled ? 'is-disabled' : ''}`}>
      <span className="bc-admin-label">
        {label}
        {suffix ? <em>{suffix}</em> : null}
      </span>
      <div className="bc-admin-number-row">
        <input
          type="number"
          className="bc-admin-input"
          value={value}
          min={min}
          max={max}
          disabled={disabled}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            if (Number.isNaN(parsed)) return;
            onChange(clampInt(parsed, min, max));
          }}
        />
        {quick.map((step) => (
          <button
            key={step}
            type="button"
            className="bc-admin-mini-btn"
            disabled={disabled}
            onClick={() => onChange(clampInt(value + step, min, max))}
          >
            +{step >= 1000 ? `${step / 1000}K` : step}
          </button>
        ))}
      </div>
      {hint ? <small className="bc-admin-hint">{hint}</small> : null}
    </div>
  );
}

function BgPreview({ bgId, bgs }: { bgId: number; bgs: BgGradient[] }) {
  const [imageFailed, setImageFailed] = useState(false);
  const bg = bgs.find((entry) => entry.id === bgId) ?? null;
  const background = bg
    ? `linear-gradient(to bottom, ${bgColor(bg.skyTop)} 0%, ${bgColor(bg.skyBottom)} 56%, ${bgColor(
        bg.groundTop,
      )} 57%, ${bgColor(bg.groundBottom)} 100%)`
    : 'linear-gradient(to bottom, #3b3124 0%, #17120c 100%)';

  useEffect(() => {
    setImageFailed(false);
  }, [bgId]);

  return (
    <div className="bc-admin-bg-preview" style={{ background }}>
      {!imageFailed ? (
        <img
          src={`/assets/ui/bg${String(bg?.imageId ?? bgId).padStart(3, '0')}.png`}
          alt={`背景 #${bgId}`}
          draggable={false}
          onError={() => setImageFailed(true)}
        />
      ) : null}
      <span className="bc-admin-bg-preview-label">
        BG #{bgId}
        {bg ? '' : ' · 漸層資料缺失'}
        {imageFailed ? ' · 無背景圖' : ''}
      </span>
    </div>
  );
}

export function AdminConsoleScreen({
  currentUser,
  onBack,
  onOpenDevTab,
  onTestPlayStage,
  onOwnSaveUpdated,
}: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTab>('stages');
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);

  const notify = useCallback<Notify>((message, tone = 'ok') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className="bc-admin-root">
      <header className="bc-admin-header">
        <div className="bc-admin-header-left">
          <button type="button" className="bc-admin-btn bc-admin-btn--ghost" onClick={onBack}>
            ← 返回遊戲
          </button>
          <span className="bc-admin-title">貓咪大戰爭 · 管理後台</span>
          <span className="bc-admin-pill bc-admin-pill--gold">
            管理員：{currentUser.username}
          </span>
        </div>

        <nav className="bc-admin-mode-tabs" aria-label="管理後台主分頁">
          <button
            type="button"
            className={`bc-admin-mode-tab ${tab === 'stages' ? 'is-active' : ''}`}
            onClick={() => setTab('stages')}
          >
            BCU 關卡編輯器
          </button>
          <button
            type="button"
            className={`bc-admin-mode-tab ${tab === 'accounts' ? 'is-active' : ''}`}
            onClick={() => setTab('accounts')}
          >
            帳號與道具管理
          </button>
          <button
            type="button"
            className={`bc-admin-mode-tab ${tab === 'ops' ? 'is-active' : ''}`}
            onClick={() => setTab('ops')}
          >
            審計與備份
          </button>
        </nav>

        <div className="bc-admin-header-right">
          <span className="bc-admin-dev-label">開發工具</span>
          <button
            type="button"
            className="bc-admin-link-btn"
            onClick={() => onOpenDevTab('data')}
          >
            數據
          </button>
          <button
            type="button"
            className="bc-admin-link-btn"
            onClick={() => onOpenDevTab('atlas')}
          >
            圖集
          </button>
          <button
            type="button"
            className="bc-admin-link-btn"
            onClick={() => onOpenDevTab('anim')}
          >
            動畫
          </button>
        </div>
      </header>

      <div className={`bc-admin-tab-panel ${tab === 'stages' ? 'is-active' : ''}`}>
        <StageEditorTab onTestPlayStage={onTestPlayStage} notify={notify} />
      </div>
      <div className={`bc-admin-tab-panel ${tab === 'accounts' ? 'is-active' : ''}`}>
        <AccountsTab
          currentUser={currentUser}
          onOwnSaveUpdated={onOwnSaveUpdated}
          notify={notify}
        />
      </div>
      <div className={`bc-admin-tab-panel ${tab === 'ops' ? 'is-active' : ''}`}>
        <OpsAuditTab active={tab === 'ops'} notify={notify} />
      </div>

      {toast ? (
        <div className={`bc-admin-toast bc-admin-toast--${toast.tone}`} role="status">
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}

function StageEditorTab({
  onTestPlayStage,
  notify,
}: {
  onTestPlayStage: (stage: ArchiveStageDef) => void;
  notify: Notify;
}) {
  const enemiesReq = useJson<Enemy[]>('/data/enemies.json');
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const bgsReq = useJson<BgGradient[]>('/data/bgs.json');
  const eocReq = useJson<EoCChapterData[]>('/data/stages_eoc.json');
  const solReq = useJson<SolSubChapterDef[]>('/data/stages_sol.json');

  const [editingId, setEditingId] = useState<number | null>(
    () => loadStageSession()?.editingId ?? null,
  );
  const [draft, setDraft] = useState<CustomStageUpsertPayload>(
    () => loadStageSession()?.draft ?? createBlankCustomStageDraft(),
  );
  const [timeUnit, setTimeUnit] = useState<TimeUnit>('s');
  const [savedStages, setSavedStages] = useState<CustomStageRecord[]>([]);
  const [stageListLoading, setStageListLoading] = useState(true);
  const [stageListError, setStageListError] = useState<string | null>(null);
  const [stageSearch, setStageSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateSearch, setTemplateSearch] = useState('');
  const [templateCategory, setTemplateCategory] = useState<'all' | StageTemplateEntry['category']>(
    'all',
  );

  const [enemyPickerWave, setEnemyPickerWave] = useState<number | null>(null);
  const [enemySearch, setEnemySearch] = useState('');
  const [enemyTraitFilter, setEnemyTraitFilter] = useState('all');

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const refreshStages = useCallback(async () => {
    setStageListLoading(true);
    try {
      const rows = await apiAdminListStages();
      setSavedStages(rows);
      setStageListError(null);
    } catch (error) {
      setStageListError(readErrorMessage(error));
    } finally {
      setStageListLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStages();
  }, [refreshStages]);

  const enemyById = useMemo(() => {
    const map = new Map<number, Enemy>();
    for (const enemy of enemiesReq.data ?? []) map.set(enemy.id, enemy);
    return map;
  }, [enemiesReq.data]);

  const savedFiltered = useMemo(() => {
    const query = stageSearch.trim().toLowerCase();
    if (!query) return savedStages;
    return savedStages.filter(
      (record) =>
        record.name.toLowerCase().includes(query) || record.code.toLowerCase().includes(query),
    );
  }, [savedStages, stageSearch]);

  const templates = useMemo<StageTemplateEntry[]>(() => {
    const rows: StageTemplateEntry[] = [];
    for (const chapter of eocReq.data ?? []) {
      const category: StageTemplateEntry['category'] =
        chapter.chapter <= 3 ? 'eoc' : chapter.chapter <= 6 ? 'itf' : 'cotc';
      for (const stage of chapter.stages) {
        rows.push({ category, group: chapter.name, stage });
      }
    }
    for (const sub of solReq.data ?? []) {
      for (const stage of sub.stages) {
        rows.push({ category: 'sol', group: `傳說篇 · ${sub.name}`, stage });
      }
    }
    return rows;
  }, [eocReq.data, solReq.data]);

  const filteredTemplates = useMemo(() => {
    const query = templateSearch.trim().toLowerCase();
    return templates.filter((entry) => {
      if (templateCategory !== 'all' && entry.category !== templateCategory) return false;
      if (!query) return true;
      return (
        entry.stage.name.toLowerCase().includes(query) ||
        entry.stage.code.toLowerCase().includes(query) ||
        entry.group.toLowerCase().includes(query)
      );
    });
  }, [templateCategory, templateSearch, templates]);

  const filteredEnemies = useMemo(() => {
    const query = enemySearch.trim().toLowerCase();
    const traitFilter = TRAIT_FILTERS.find((filter) => filter.key === enemyTraitFilter);
    return (enemiesReq.data ?? []).filter((enemy) => {
      if (query) {
        const matchesQuery =
          String(enemy.id).includes(query) ||
          enemy.name.toLowerCase().includes(query) ||
          String(enemy.tUnitRow) === query;
        if (!matchesQuery) return false;
      }
      if (traitFilter && traitFilter.aliases.length > 0) {
        return enemy.traits.some((trait) => traitFilter.aliases.includes(trait));
      }
      return true;
    });
  }, [enemiesReq.data, enemySearch, enemyTraitFilter]);

  const patchDraft = (patch: Partial<CustomStageUpsertPayload>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const patchStage = (patch: Partial<StageDef>) => {
    setDraft((prev) => ({ ...prev, stage: { ...prev.stage, ...patch } }));
  };

  const setStageName = (name: string) => {
    setDraft((prev) => ({ ...prev, name, stage: { ...prev.stage, name } }));
  };

  const setStageCode = (code: string) => {
    setDraft((prev) => ({ ...prev, code, stage: { ...prev.stage, code } }));
  };

  const handleNewStage = () => {
    setEditingId(null);
    setDraft(createBlankCustomStageDraft());
  };

  const handleSelectSaved = (record: CustomStageRecord) => {
    const next = recordToDraft(record);
    if (!next) {
      notify('無法讀取此關卡資料', 'err');
      return;
    }
    setEditingId(record.id);
    setDraft(next);
  };

  const handleDuplicateSaved = (record: CustomStageRecord) => {
    const next = recordToDraft(record);
    if (!next) {
      notify('無法複製此關卡資料', 'err');
      return;
    }
    setEditingId(null);
    setDraft({
      ...next,
      name: `${next.name} 複製`,
      code: `${next.code || record.code}-copy`,
      published: false,
      stage: { ...next.stage, name: `${next.name} 複製`, code: `${next.code || record.code}-copy` },
    });
  };

  const handleDeleteSaved = async (record: CustomStageRecord) => {
    if (!window.confirm(`確定要刪除自訂關卡「${record.name}」嗎？`)) return;
    setBusy(`delete-stage-${record.id}`);
    try {
      await apiAdminDeleteStage(record.id);
      if (editingId === record.id) {
        setEditingId(null);
        setDraft(createBlankCustomStageDraft());
      }
      await refreshStages();
      notify(`已刪除關卡「${record.name}」`);
    } catch (error) {
      notify(`刪除失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleCloneTemplate = (stage: StageDef) => {
    setDraft((prev) => ({
      ...prev,
      stage: {
        ...prev.stage,
        width: stage.width,
        baseHp: stage.baseHp,
        maxEnemies: stage.maxEnemies,
        energy: stage.energy,
        bgId: stage.bgId,
        bgmId: stage.bgmId,
        bossBgmId: stage.bossBgmId,
        bossBgmHpPercent: stage.bossBgmHpPercent,
        noContinues: Boolean(stage.noContinues),
        waves: stage.waves.map((wave) => ({ ...wave })),
        restriction: stage.restriction ? { ...stage.restriction } : undefined,
      },
    }));
    setTemplateOpen(false);
    notify('已套用官方關卡範本');
  };

  const handleTestPlay = () => {
    const archive = draftToArchive(draft, editingId);
    saveStageSession(editingId, draft);
    onTestPlayStage(archive);
  };

  const handleExport = () => {
    const text = JSON.stringify(draft, null, 2);
    downloadJson(`${(draft.code || 'custom-stage').replace(/[^\w.-]+/g, '_')}.json`, text);
    void copyText(text).then((ok) => {
      notify(ok ? '已下載並複製關卡 JSON' : '已下載關卡 JSON', ok ? 'ok' : 'err');
    });
  };

  const handleImport = () => {
    try {
      const parsed = JSON.parse(importText) as unknown;
      const next = normalizeDraft(parsed);
      if (!next) {
        setImportError('格式錯誤：找不到有效的 stage / waves 資料');
        return;
      }
      setEditingId(null);
      setDraft(next);
      setImportOpen(false);
      setImportText('');
      setImportError(null);
      notify('已匯入關卡草稿（尚未儲存）');
    } catch (error) {
      setImportError(`JSON 解析失敗：${readErrorMessage(error)}`);
    }
  };

  const handleSaveStage = async () => {
    if (!draft.name.trim()) {
      notify('請先輸入關卡名稱', 'err');
      return;
    }
    const code = draft.code?.trim() ?? '';
    const payload: CustomStageUpsertPayload = {
      ...draft,
      name: draft.name.trim(),
      mapName: draft.mapName.trim() || '自訂關卡',
      difficulty: draft.difficulty,
      code: code || undefined,
      stage: {
        ...draft.stage,
        id: editingId ?? draft.stage.id ?? 0,
        code,
        name: draft.name.trim(),
        waves: draft.stage.waves.map((wave) => ({ ...wave })),
        restriction: draft.stage.restriction ? { ...draft.stage.restriction } : undefined,
      },
    };
    setBusy('save-stage');
    try {
      const saved =
        editingId === null
          ? await apiAdminCreateStage(payload)
          : await apiAdminUpdateStage(editingId, payload);
      setEditingId(saved.id);
      const nextDraft = recordToDraft(saved);
      if (nextDraft) setDraft(nextDraft);
      await refreshStages();
      notify(editingId === null ? '已建立並儲存關卡' : '已更新關卡');
    } catch (error) {
      notify(`儲存失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const updateWave = (index: number, patch: Partial<StageWave>) => {
    setDraft((prev) => ({
      ...prev,
      stage: {
        ...prev.stage,
        waves: prev.stage.waves.map((wave, waveIndex) =>
          waveIndex === index ? { ...wave, ...patch } : wave,
        ),
      },
    }));
  };

  const addWave = () => {
    setDraft((prev) => {
      const last = prev.stage.waves[prev.stage.waves.length - 1];
      const next: StageWave = {
        enemyId: 0,
        tUnitRow: 2,
        count: 1,
        startFrame: last ? last.startFrame + Math.max(30, last.maxRespawn) : 0,
        minRespawn: 60,
        maxRespawn: 120,
        baseHpPercent: 100,
        zMin: 0,
        zMax: 9,
        bossType: 0,
        magnification: 100,
        atkMagnification: 100,
        killCount: 0,
      };
      return { ...prev, stage: { ...prev.stage, waves: [...prev.stage.waves, next] } };
    });
  };

  const duplicateWave = (index: number) => {
    setDraft((prev) => {
      const source = prev.stage.waves[index];
      if (!source) return prev;
      const waves = [...prev.stage.waves];
      waves.splice(index + 1, 0, { ...source });
      return { ...prev, stage: { ...prev.stage, waves } };
    });
  };

  const removeWave = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      stage: { ...prev.stage, waves: prev.stage.waves.filter((_, waveIndex) => waveIndex !== index) },
    }));
  };

  const moveWave = (index: number, direction: -1 | 1) => {
    setDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.stage.waves.length) return prev;
      const waves = [...prev.stage.waves];
      const [entry] = waves.splice(index, 1);
      waves.splice(target, 0, entry);
      return { ...prev, stage: { ...prev.stage, waves } };
    });
  };

  const selectEnemy = (enemy: Enemy) => {
    if (enemyPickerWave === null) return;
    updateWave(enemyPickerWave, { enemyId: enemy.id, tUnitRow: enemy.tUnitRow });
    setEnemyPickerWave(null);
  };

  const framesToDisplay = (frames: number): number =>
    timeUnit === 'f' ? Math.round(frames) : Math.round((frames / 30) * 100) / 100;

  const displayToFrames = (value: string): number => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(0, Math.round(timeUnit === 'f' ? parsed : parsed * 30));
  };

  const timelineMaxFrame = Math.max(30, ...draft.stage.waves.map((wave) => wave.startFrame));
  const timelineSeconds = Math.max(1, Math.ceil(timelineMaxFrame / 30));
  const hpTriggers = draft.stage.waves
    .map((wave, index) => ({ wave, index }))
    .filter(({ wave }) => wave.baseHpPercent < 100);

  const restriction = draft.stage.restriction;
  const restrictionEnabled = Boolean(restriction);

  const setRestriction = (patch: Partial<StageRestriction>) => {
    setDraft((prev) => {
      const current = prev.stage.restriction ?? {
        rarityMask: 63,
        maxDeploy: 0,
        onlyRow1: false,
        minCost: 0,
        maxCost: 0,
      };
      return { ...prev, stage: { ...prev.stage, restriction: { ...current, ...patch } } };
    });
  };

  const toggleRestriction = (enabled: boolean) => {
    patchStage({
      restriction: enabled
        ? { rarityMask: 63, maxDeploy: 0, onlyRow1: false, minCost: 0, maxCost: 0 }
        : undefined,
    });
  };

  return (
    <div className="bc-admin-stage-layout">
      <aside className="bc-admin-sidebar">
        <div className="bc-admin-sidebar-scroll">
          <div className="bc-admin-side-actions">
            <button type="button" className="bc-admin-btn bc-admin-btn--gold" onClick={handleNewStage}>
              + 新增空白關卡
            </button>
            <button
              type="button"
              className="bc-admin-btn"
              onClick={() => {
                setTemplateSearch('');
                setTemplateOpen(true);
              }}
            >
              官方關卡範本
            </button>
          </div>

          <input
            type="search"
            className="bc-admin-input bc-admin-search"
            placeholder="搜尋自訂關卡名稱 / 代碼…"
            value={stageSearch}
            onChange={(event) => setStageSearch(event.target.value)}
          />

          <div className="bc-admin-side-heading">
            <span>自訂關卡</span>
            <span className="bc-admin-count-badge">{savedFiltered.length}</span>
          </div>

          <div className="bc-admin-stage-list">
            {stageListLoading ? <div className="bc-admin-empty-line">載入中…</div> : null}
            {!stageListLoading && stageListError ? (
              <div className="bc-admin-error-line">無法取得關卡清單：{stageListError}</div>
            ) : null}
            {!stageListLoading && !stageListError && savedFiltered.length === 0 ? (
              <div className="bc-admin-empty-line">尚無自訂關卡</div>
            ) : null}
            {savedFiltered.map((record) => (
              <div
                key={record.id}
                className={`bc-admin-stage-item ${editingId === record.id ? 'is-selected' : ''}`}
              >
                <button
                  type="button"
                  className="bc-admin-stage-item-main"
                  onClick={() => handleSelectSaved(record)}
                >
                  <span className="bc-admin-stage-item-name">{record.name}</span>
                  <span className="bc-admin-stage-item-code">{record.code}</span>
                  <span className="bc-admin-stage-item-meta">
                    <span
                      className={`bc-admin-pill ${
                        record.published ? 'bc-admin-pill--gold' : 'bc-admin-pill--slate'
                      }`}
                    >
                      {record.published ? '公開' : '草稿'}
                    </span>
                    <span>{record.stage.waves?.length ?? 0} 波</span>
                    <span>城 HP {fmtNumber(record.stage.baseHp)}</span>
                  </span>
                </button>
                <div className="bc-admin-stage-item-tools">
                  <button
                    type="button"
                    className="bc-admin-icon-btn"
                    title="複製關卡"
                    aria-label={`複製 ${record.name}`}
                    onClick={() => handleDuplicateSaved(record)}
                  >
                    ⧉
                  </button>
                  <button
                    type="button"
                    className="bc-admin-icon-btn bc-admin-icon-btn--danger"
                    title="刪除關卡"
                    aria-label={`刪除 ${record.name}`}
                    disabled={busy === `delete-stage-${record.id}`}
                    onClick={() => void handleDeleteSaved(record)}
                  >
                    🗑
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <section className="bc-admin-workspace">
        <div className="bc-admin-actionbar">
          <input
            type="text"
            className="bc-admin-input bc-admin-stage-name-input"
            value={draft.name}
            placeholder="輸入關卡名稱…"
            onChange={(event) => setStageName(event.target.value)}
          />
          <label className="bc-admin-check bc-admin-publish-check">
            <input
              type="checkbox"
              checked={draft.published}
              onChange={(event) => patchDraft({ published: event.target.checked })}
            />
            <span>公開給所有玩家</span>
          </label>
          <button type="button" className="bc-admin-btn bc-admin-btn--gold" onClick={handleTestPlay}>
            立即試玩 ▶
          </button>
          <button type="button" className="bc-admin-btn" onClick={handleExport}>
            匯出 JSON
          </button>
          <button
            type="button"
            className="bc-admin-btn"
            onClick={() => {
              setImportError(null);
              setImportOpen(true);
            }}
          >
            匯入 JSON
          </button>
          <button
            type="button"
            className="bc-admin-btn bc-admin-btn--gold"
            disabled={busy === 'save-stage'}
            onClick={() => void handleSaveStage()}
          >
            {busy === 'save-stage' ? '儲存中…' : '儲存關卡'}
          </button>
        </div>

        <div className="bc-admin-workspace-scroll">
          {enemiesReq.error || unitsReq.error || itemsReq.error || bgsReq.error ? (
            <div className="bc-admin-error-line">
              部分遊戲資料載入失敗：{enemiesReq.error ?? unitsReq.error ?? itemsReq.error ?? bgsReq.error}
            </div>
          ) : null}

          <section className="bc-admin-card">
            <div className="bc-admin-card-head">
              <h2>關卡基礎設定</h2>
              <span className="bc-admin-card-note">BCU Stage Info</span>
            </div>
            <div className="bc-admin-grid bc-admin-grid--4">
              <Field label="系列 / 地圖名">
                <input
                  type="text"
                  className="bc-admin-input"
                  value={draft.mapName}
                  onChange={(event) => patchDraft({ mapName: event.target.value })}
                />
              </Field>
              <Field label="難度標籤">
                <select
                  className="bc-admin-select"
                  value={draft.difficulty}
                  onChange={(event) => patchDraft({ difficulty: event.target.value })}
                >
                  {DIFFICULTIES.map((difficulty) => (
                    <option key={difficulty} value={difficulty}>
                      {difficulty}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="關卡代碼" hint="可留空">
                <input
                  type="text"
                  className="bc-admin-input bc-admin-mono"
                  placeholder="custom-..."
                  value={draft.code ?? ''}
                  onChange={(event) => setStageCode(event.target.value)}
                />
              </Field>
              <Field label="排序">
                <input
                  type="number"
                  className="bc-admin-input"
                  value={draft.sortOrder}
                  min={0}
                  onChange={(event) =>
                    patchDraft({ sortOrder: clampInt(Number(event.target.value), 0, 999999) })
                  }
                />
              </Field>
              <Field label="關卡簡介" className="bc-admin-span-2">
                <textarea
                  className="bc-admin-textarea"
                  rows={2}
                  value={draft.description}
                  placeholder="提供給玩家的關卡說明…"
                  onChange={(event) => patchDraft({ description: event.target.value })}
                />
              </Field>
              <Field label="戰場寬度" hint="1600 ~ 12000">
                <input
                  type="number"
                  className="bc-admin-input"
                  value={draft.stage.width}
                  min={1600}
                  max={12000}
                  onChange={(event) =>
                    patchStage({ width: clampInt(Number(event.target.value), 1600, 12000) })
                  }
                />
              </Field>
              <Field label="敵城體力">
                <input
                  type="number"
                  className="bc-admin-input"
                  value={draft.stage.baseHp}
                  min={1}
                  onChange={(event) =>
                    patchStage({
                      baseHp: clampInt(Number(event.target.value), 1, 99999999),
                    })
                  }
                />
                <div className="bc-admin-quick-values">
                  {[10000, 100000, 1000000].map((value) => (
                    <button
                      key={value}
                      type="button"
                      className="bc-admin-mini-btn"
                      onClick={() => patchStage({ baseHp: value })}
                    >
                      {fmtNumber(value)}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="同屏敵上限">
                <input
                  type="number"
                  className="bc-admin-input"
                  value={draft.stage.maxEnemies}
                  min={1}
                  max={99}
                  onChange={(event) =>
                    patchStage({ maxEnemies: clampInt(Number(event.target.value), 1, 99) })
                  }
                />
              </Field>
              <Field label="統率力">
                <input
                  type="number"
                  className="bc-admin-input"
                  value={draft.stage.energy}
                  min={0}
                  onChange={(event) =>
                    patchStage({ energy: clampInt(Number(event.target.value), 0, 9999) })
                  }
                />
              </Field>
              <Field label="額外 XP">
                <input
                  type="number"
                  className="bc-admin-input"
                  value={draft.stage.bonusXp ?? 0}
                  min={0}
                  onChange={(event) =>
                    patchStage({ bonusXp: clampInt(Number(event.target.value), 0, 99999999) })
                  }
                />
              </Field>
              <Field label="出擊間隔 Min" hint="幀">
                <input
                  type="number"
                  className="bc-admin-input"
                  min={0}
                  value={draft.stage.minSpawnInterval}
                  onChange={(event) =>
                    patchStage({
                      minSpawnInterval: clampInt(Number(event.target.value), 0, 9999),
                    })
                  }
                />
              </Field>
              <Field label="出擊間隔 Max" hint="幀">
                <input
                  type="number"
                  className="bc-admin-input"
                  min={0}
                  value={draft.stage.maxSpawnInterval}
                  onChange={(event) =>
                    patchStage({
                      maxSpawnInterval: clampInt(Number(event.target.value), 0, 9999),
                    })
                  }
                />
              </Field>
              <div className="bc-admin-field bc-admin-checkbox-field">
                <span className="bc-admin-label">續關規則</span>
                <label className="bc-admin-check">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.stage.noContinues)}
                    onChange={(event) => patchStage({ noContinues: event.target.checked })}
                  />
                  <span>禁止續關</span>
                </label>
              </div>
            </div>
          </section>

          <section className="bc-admin-card">
            <div className="bc-admin-card-head">
              <h2>背景、音樂、獎勵與出擊限制</h2>
              <span className="bc-admin-card-note">Presentation & Rules</span>
            </div>

            <div className="bc-admin-bg-layout">
              <div className="bc-admin-bg-controls">
                <Field label="背景 ID (bgId)">
                  <input
                    type="number"
                    className="bc-admin-input"
                    value={draft.stage.bgId}
                    min={0}
                    onChange={(event) =>
                      patchStage({ bgId: clampInt(Number(event.target.value), 0, 9999) })
                    }
                  />
                </Field>
                <Field label="快速預設背景">
                  <select
                    className="bc-admin-select"
                    value={draft.stage.bgId}
                    onChange={(event) => patchStage({ bgId: Number(event.target.value) })}
                  >
                    {(bgsReq.data ?? []).map((bg) => (
                      <option key={bg.id} value={bg.id}>
                        BG #{bg.id}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <BgPreview bgId={draft.stage.bgId} bgs={bgsReq.data ?? []} />
            </div>

            <div className="bc-admin-subsection">
              <h3>BGM 設定</h3>
              <div className="bc-admin-grid bc-admin-grid--4">
                <Field label="通常 BGM (bgmId)">
                  <select
                    className="bc-admin-select"
                    value={draft.stage.bgmId}
                    onChange={(event) => patchStage({ bgmId: Number(event.target.value) })}
                  >
                    {BGM_IDS.map((id) => (
                      <option key={id} value={id}>
                        BGM #{String(id).padStart(3, '0')}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Boss BGM (bossBgmId)">
                  <select
                    className="bc-admin-select"
                    value={draft.stage.bossBgmId}
                    onChange={(event) => patchStage({ bossBgmId: Number(event.target.value) })}
                  >
                    {BGM_IDS.map((id) => (
                      <option key={id} value={id}>
                        BGM #{String(id).padStart(3, '0')}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Boss BGM 觸發血量" hint={`${draft.stage.bossBgmHpPercent}%`}>
                  <div className="bc-admin-range-row">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draft.stage.bossBgmHpPercent}
                      onChange={(event) =>
                        patchStage({ bossBgmHpPercent: Number(event.target.value) })
                      }
                    />
                    <input
                      type="number"
                      className="bc-admin-input bc-admin-input--short"
                      min={0}
                      max={100}
                      value={draft.stage.bossBgmHpPercent}
                      onChange={(event) =>
                        patchStage({
                          bossBgmHpPercent: clampInt(Number(event.target.value), 0, 100),
                        })
                      }
                    />
                  </div>
                </Field>
                <div className="bc-admin-field">
                  <span className="bc-admin-label">BGM 試聽</span>
                  <div className="bc-admin-inline-buttons">
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--small"
                      onClick={() => {
                        soundManager.playBgm(draft.stage.bgmId);
                        notify(`試聽 BGM #${draft.stage.bgmId}`);
                      }}
                    >
                      試聽 BGM
                    </button>
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--small"
                      onClick={() => soundManager.stopBgm()}
                    >
                      停止
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="bc-admin-subsection">
              <h3>通關獎勵</h3>
              <div className="bc-admin-grid bc-admin-grid--4">
                <Field label="掉落道具" hint="選填">
                  <select
                    className="bc-admin-select"
                    value={draft.stage.dropItemId ?? ''}
                    onChange={(event) =>
                      patchStage({
                        dropItemId: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  >
                    <option value="">無</option>
                    {(itemsReq.data ?? []).map((item) => (
                      <option key={item.id} value={item.id}>
                        #{item.id} {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="掉落數量" hint="1 ~ 99">
                  <input
                    type="number"
                    className="bc-admin-input"
                    min={1}
                    max={99}
                    value={draft.stage.dropItemCount ?? 1}
                    onChange={(event) =>
                      patchStage({
                        dropItemCount: clampInt(Number(event.target.value), 1, 99),
                      })
                    }
                  />
                </Field>
                <Field label="掉落機率" hint="% · 0 ~ 100">
                  <input
                    type="number"
                    className="bc-admin-input"
                    min={0}
                    max={100}
                    value={draft.stage.dropChance ?? 100}
                    onChange={(event) =>
                      patchStage({
                        dropChance: clampInt(Number(event.target.value), 0, 100),
                      })
                    }
                  />
                </Field>
                <Field label="掉落角色" hint="選填">
                  <select
                    className="bc-admin-select"
                    value={draft.stage.dropUnitAssetId ?? ''}
                    onChange={(event) =>
                      patchStage({
                        dropUnitAssetId:
                          event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  >
                    <option value="">無</option>
                    {(unitsReq.data ?? []).map((unit) => (
                      <option key={unit.assetId} value={unit.assetId}>
                        #{unit.assetId} {unit.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>

            <div className="bc-admin-subsection">
              <div className="bc-admin-subsection-head">
                <h3>出擊限制</h3>
                <label className="bc-admin-check">
                  <input
                    type="checkbox"
                    checked={restrictionEnabled}
                    onChange={(event) => toggleRestriction(event.target.checked)}
                  />
                  <span>啟用出擊限制</span>
                </label>
              </div>
              {restrictionEnabled && restriction ? (
                <div className="bc-admin-restriction">
                  <div className="bc-admin-rarity-checks">
                    {STAGE_RARITIES.map((rarity) => (
                      <label key={rarity.bit} className="bc-admin-check">
                        <input
                          type="checkbox"
                          checked={(restriction.rarityMask & rarity.bit) !== 0}
                          onChange={(event) => {
                            const nextMask = event.target.checked
                              ? restriction.rarityMask | rarity.bit
                              : restriction.rarityMask & ~rarity.bit;
                            setRestriction({ rarityMask: nextMask });
                          }}
                        />
                        <span>{rarity.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="bc-admin-grid bc-admin-grid--4">
                    <Field label="最大出擊數" hint="0 = 不限">
                      <input
                        type="number"
                        className="bc-admin-input"
                        min={0}
                        value={restriction.maxDeploy}
                        onChange={(event) =>
                          setRestriction({
                            maxDeploy: clampInt(Number(event.target.value), 0, 999),
                          })
                        }
                      />
                    </Field>
                    <div className="bc-admin-field">
                      <span className="bc-admin-label">限制第一排</span>
                      <label className="bc-admin-check">
                        <input
                          type="checkbox"
                          checked={restriction.onlyRow1}
                          onChange={(event) => setRestriction({ onlyRow1: event.target.checked })}
                        />
                        <span>僅限第 1 排</span>
                      </label>
                    </div>
                    <Field label="最低費用">
                      <input
                        type="number"
                        className="bc-admin-input"
                        min={0}
                        value={restriction.minCost}
                        onChange={(event) =>
                          setRestriction({
                            minCost: clampInt(Number(event.target.value), 0, 99999),
                          })
                        }
                      />
                    </Field>
                    <Field label="最高費用" hint="0 = 不限">
                      <input
                        type="number"
                        className="bc-admin-input"
                        min={0}
                        value={restriction.maxCost}
                        onChange={(event) =>
                          setRestriction({
                            maxCost: clampInt(Number(event.target.value), 0, 99999),
                          })
                        }
                      />
                    </Field>
                  </div>
                </div>
              ) : (
                <p className="bc-admin-muted-note">未啟用限制時，所有角色皆可出擊。</p>
              )}
            </div>
          </section>

          <section className="bc-admin-card">
            <div className="bc-admin-card-head">
              <h2>BCU 敵人出擊波次表</h2>
              <div className="bc-admin-wave-head-actions">
                <span className="bc-admin-pill bc-admin-pill--slate">
                  共 {draft.stage.waves.length} 波
                </span>
                <div className="bc-admin-segment">
                  <span>時間單位</span>
                  <button
                    type="button"
                    className={timeUnit === 's' ? 'is-active' : ''}
                    onClick={() => setTimeUnit('s')}
                  >
                    秒 (s)
                  </button>
                  <button
                    type="button"
                    className={timeUnit === 'f' ? 'is-active' : ''}
                    onClick={() => setTimeUnit('f')}
                  >
                    幀 (f)
                  </button>
                </div>
                <button type="button" className="bc-admin-btn bc-admin-btn--gold" onClick={addWave}>
                  + 新增波次
                </button>
              </div>
            </div>

            <div className="bc-admin-wave-wrap">
              <table className="bc-admin-wave-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>敵人 (點擊更換)</th>
                    <th>Boss</th>
                    <th>數量 (0=∞)</th>
                    <th>敵城血%</th>
                    <th>初出 ({timeUnit === 's' ? '秒' : '幀'})</th>
                    <th>間隔 Min ({timeUnit === 's' ? '秒' : '幀'})</th>
                    <th>間隔 Max ({timeUnit === 's' ? '秒' : '幀'})</th>
                    <th>HP倍率%</th>
                    <th>ATK倍率%</th>
                    <th>擊殺前置</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.stage.waves.map((wave, index) => {
                    const enemy = enemyById.get(wave.enemyId);
                    return (
                      <tr key={`${wave.enemyId}-${index}`}>
                        <td className="bc-admin-wave-index">{index + 1}</td>
                        <td>
                          <button
                            type="button"
                            className="bc-admin-enemy-cell"
                            onClick={() => {
                              setEnemySearch('');
                              setEnemyTraitFilter('all');
                              setEnemyPickerWave(index);
                            }}
                          >
                            <span>{enemy?.name ?? `未知敵人 #${wave.enemyId}`}</span>
                            <small>#{wave.enemyId}</small>
                          </button>
                        </td>
                        <td>
                          <select
                            className="bc-admin-select bc-admin-select--tiny"
                            value={wave.bossType}
                            onChange={(event) =>
                              updateWave(index, { bossType: Number(event.target.value) })
                            }
                          >
                            <option value={0}>0 無</option>
                            <option value={1}>1 震動</option>
                            <option value={2}>2 無震</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={0}
                            value={wave.count}
                            onChange={(event) =>
                              updateWave(index, {
                                count: clampInt(Number(event.target.value), 0, 9999),
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={0}
                            max={999}
                            value={wave.baseHpPercent}
                            onChange={(event) =>
                              updateWave(index, {
                                baseHpPercent: clampInt(Number(event.target.value), 0, 999),
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={0}
                            step={timeUnit === 's' ? 0.1 : 1}
                            value={framesToDisplay(wave.startFrame)}
                            onChange={(event) =>
                              updateWave(index, { startFrame: displayToFrames(event.target.value) })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={0}
                            step={timeUnit === 's' ? 0.1 : 1}
                            value={framesToDisplay(wave.minRespawn)}
                            onChange={(event) =>
                              updateWave(index, { minRespawn: displayToFrames(event.target.value) })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={0}
                            step={timeUnit === 's' ? 0.1 : 1}
                            value={framesToDisplay(wave.maxRespawn)}
                            onChange={(event) =>
                              updateWave(index, { maxRespawn: displayToFrames(event.target.value) })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={1}
                            value={wave.magnification}
                            onChange={(event) =>
                              updateWave(index, {
                                magnification: clampInt(Number(event.target.value), 1, 99999),
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={1}
                            value={wave.atkMagnification ?? 100}
                            onChange={(event) =>
                              updateWave(index, {
                                atkMagnification: clampInt(Number(event.target.value), 1, 99999),
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--wave"
                            min={0}
                            value={wave.killCount ?? 0}
                            onChange={(event) =>
                              updateWave(index, {
                                killCount: clampInt(Number(event.target.value), 0, 9999),
                              })
                            }
                          />
                        </td>
                        <td>
                          <div className="bc-admin-wave-actions">
                            <button
                              type="button"
                              className="bc-admin-icon-btn"
                              title="上移"
                              disabled={index === 0}
                              onClick={() => moveWave(index, -1)}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="bc-admin-icon-btn"
                              title="下移"
                              disabled={index === draft.stage.waves.length - 1}
                              onClick={() => moveWave(index, 1)}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              className="bc-admin-icon-btn"
                              title="複製波次"
                              onClick={() => duplicateWave(index)}
                            >
                              ⧉
                            </button>
                            <button
                              type="button"
                              className="bc-admin-icon-btn bc-admin-icon-btn--danger"
                              title="刪除波次"
                              onClick={() => removeWave(index)}
                            >
                              ✕
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {draft.stage.waves.length === 0 ? (
                <div className="bc-admin-empty-line">尚未設定任何敵人波次，點擊「+ 新增波次」開始。</div>
              ) : null}
            </div>

            <div className="bc-admin-timeline">
              <div className="bc-admin-timeline-title">
                <span>出擊時間軸</span>
                <span>0s – {timelineSeconds}s</span>
              </div>
              <div className="bc-admin-timeline-stage">
                <div className="bc-admin-timeline-track" />
                {draft.stage.waves.map((wave, index) => {
                  const enemy = enemyById.get(wave.enemyId);
                  const left = Math.max(0, Math.min(100, (wave.startFrame / timelineMaxFrame) * 100));
                  return (
                    <span
                      className="bc-admin-timeline-marker"
                      key={`marker-${index}`}
                      style={{ left: `${left}%` }}
                      title={`${wave.startFrame} 幀・${enemy?.name ?? `#${wave.enemyId}`} × ${
                        wave.count || '∞'
                      }`}
                    >
                      {index + 1}
                    </span>
                  );
                })}
                <span className="bc-admin-timeline-tick bc-admin-timeline-tick--start">0s</span>
                <span className="bc-admin-timeline-tick bc-admin-timeline-tick--end">
                  {timelineSeconds}s
                </span>
              </div>
              <div className="bc-admin-timeline-badges">
                {hpTriggers.length === 0 ? (
                  <span className="bc-admin-muted-note">尚無 HP 觸發波次</span>
                ) : (
                  hpTriggers.map(({ wave, index }) => (
                    <span className="bc-admin-hp-badge" key={`hp-${index}`}>
                      ≤{wave.baseHpPercent}% Boss: {enemyById.get(wave.enemyId)?.name ?? `#${wave.enemyId}`}
                    </span>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </section>

      {templateOpen ? (
        <AdminModal title="官方關卡範本" onClose={() => setTemplateOpen(false)} width={780}>
          <div className="bc-admin-modal-toolbar">
            <input
              type="search"
              className="bc-admin-input"
              placeholder="搜尋關卡名稱 / 代碼 / 系列…"
              value={templateSearch}
              onChange={(event) => setTemplateSearch(event.target.value)}
              autoFocus
            />
            <div className="bc-admin-pill-row">
              {(
                [
                  ['all', '全部'],
                  ['eoc', 'EoC 世界篇'],
                  ['itf', 'ItF 未來篇'],
                  ['cotc', 'CotC 宇宙篇'],
                  ['sol', 'SoL 傳說篇'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`bc-admin-filter-pill ${templateCategory === key ? 'is-active' : ''}`}
                  onClick={() => setTemplateCategory(key)}
                >
                  {label}
                </button>
              ))}
              <span className="bc-admin-count-badge">{filteredTemplates.length}</span>
            </div>
          </div>
          <div className="bc-admin-template-list">
            {filteredTemplates.map((entry) => (
              <button
                key={entry.stage.code}
                type="button"
                className="bc-admin-template-row"
                onClick={() => handleCloneTemplate(entry.stage)}
              >
                <span className="bc-admin-template-group">{entry.group}</span>
                <span className="bc-admin-template-name">{entry.stage.name}</span>
                <span className="bc-admin-template-code">{entry.stage.code}</span>
                <span className="bc-admin-template-meta">
                  寬 {entry.stage.width} · 城 {fmtNumber(entry.stage.baseHp)} · {entry.stage.waves.length} 波
                </span>
              </button>
            ))}
            {filteredTemplates.length === 0 ? (
              <div className="bc-admin-empty-line">找不到符合條件的官方關卡</div>
            ) : null}
          </div>
        </AdminModal>
      ) : null}

      {enemyPickerWave !== null ? (
        <AdminModal
          title={`選擇敵人 · 第 ${enemyPickerWave + 1} 波`}
          onClose={() => setEnemyPickerWave(null)}
          width={900}
        >
          <div className="bc-admin-modal-toolbar">
            <input
              type="search"
              className="bc-admin-input"
              placeholder="搜尋敵人 ID / 名稱…"
              value={enemySearch}
              onChange={(event) => setEnemySearch(event.target.value)}
              autoFocus
            />
            <div className="bc-admin-pill-row">
              {TRAIT_FILTERS.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  className={`bc-admin-filter-pill ${
                    enemyTraitFilter === filter.key ? 'is-active' : ''
                  }`}
                  onClick={() => setEnemyTraitFilter(filter.key)}
                >
                  {filter.label}
                </button>
              ))}
              <span className="bc-admin-count-badge">{filteredEnemies.length}</span>
            </div>
          </div>
          <div className="bc-admin-enemy-picker-list">
            {filteredEnemies.slice(0, 250).map((enemy) => (
              <button
                key={enemy.id}
                type="button"
                className="bc-admin-enemy-picker-row"
                onClick={() => selectEnemy(enemy)}
              >
                <span className="bc-admin-enemy-id">#{enemy.id}</span>
                <span className="bc-admin-enemy-name">{enemy.name}</span>
                <span className="bc-admin-trait-badges">
                  {enemy.traits.map((trait) => (
                    <span key={trait}>{trait}</span>
                  ))}
                </span>
                <span className="bc-admin-enemy-stat">HP {fmtNumber(enemy.hp)}</span>
                <span className="bc-admin-enemy-stat">ATK {fmtNumber(enemy.damage)}</span>
                <span className="bc-admin-enemy-stat">Range {fmtNumber(enemy.range)}</span>
              </button>
            ))}
            {filteredEnemies.length > 250 ? (
              <div className="bc-admin-empty-line">僅顯示前 250 筆，請輸入關鍵字縮小範圍。</div>
            ) : null}
            {filteredEnemies.length === 0 ? (
              <div className="bc-admin-empty-line">找不到符合條件的敵人</div>
            ) : null}
          </div>
        </AdminModal>
      ) : null}

      {importOpen ? (
        <AdminModal title="匯入關卡 JSON" onClose={() => setImportOpen(false)} width={640}>
          <p className="bc-admin-modal-hint">
            貼上先前匯出的關卡 JSON（BCU payload 或完整關卡資料皆可），套用後請記得儲存關卡。
          </p>
          <textarea
            className="bc-admin-textarea bc-admin-json-input"
            value={importText}
            placeholder='{ "name": "我的關卡", "stage": { "waves": [] } }'
            onChange={(event) => {
              setImportText(event.target.value);
              setImportError(null);
            }}
            spellCheck={false}
          />
          {importError ? <div className="bc-admin-error-line">{importError}</div> : null}
          <div className="bc-admin-modal-actions">
            <button type="button" className="bc-admin-btn" onClick={() => setImportOpen(false)}>
              取消
            </button>
            <button
              type="button"
              className="bc-admin-btn bc-admin-btn--gold"
              disabled={!importText.trim()}
              onClick={handleImport}
            >
              匯入草稿
            </button>
          </div>
        </AdminModal>
      ) : null}
    </div>
  );
}

function AccountsTab({
  currentUser,
  onOwnSaveUpdated,
  notify,
}: {
  currentUser: AuthUser;
  onOwnSaveUpdated: (nextSave: SaveData, updatedAt: number) => void;
  notify: Notify;
}) {
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const unitsReq = useJson<Unit[]>('/data/units.json');

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userListLoading, setUserListLoading] = useState(true);
  const [userListError, setUserListError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUserRow | null>(null);
  const [userSave, setUserSave] = useState<SaveData | null>(null);
  const [userSaveLoading, setUserSaveLoading] = useState(false);
  const [accountSubTab, setAccountSubTab] = useState<AccountSubTab>('basics');
  const [busy, setBusy] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createUsername, setCreateUsername] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<UserRole>('user');

  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');

  const [itemCategory, setItemCategory] = useState('all');
  const [unitSearch, setUnitSearch] = useState('');
  const [unitRarity, setUnitRarity] = useState('all');
  const [unitOwnership, setUnitOwnership] = useState<'all' | 'owned' | 'unowned'>('all');
  const [unitPage, setUnitPage] = useState(0);
  const [rawJson, setRawJson] = useState('');

  const refreshUsers = useCallback(async () => {
    setUserListLoading(true);
    try {
      const rows = await apiAdminListUsersDetailed();
      setUsers(rows);
      setUserListError(null);
    } catch (error) {
      setUserListError(readErrorMessage(error));
    } finally {
      setUserListLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUsers();
  }, [refreshUsers]);

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    if (!query) return users;
    return users.filter((user) => user.username.toLowerCase().includes(query));
  }, [userSearch, users]);

  const openUser = async (user: AdminUserRow) => {
    setSelectedUser(user);
    setUserSave(null);
    setUserSaveLoading(true);
    try {
      const result = await apiAdminGetUserSave(user.id);
      const nextSave = normalizeSave(result.save ?? createDefaultSave());
      setSelectedUser(result.user);
      setUsers((prev) =>
        prev.map((row) => (row.id === result.user.id ? { ...row, ...result.user } : row)),
      );
      setUserSave(nextSave);
      setRawJson(JSON.stringify(nextSave, null, 2));
      setAccountSubTab('basics');
    } catch (error) {
      notify(`讀取存檔失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setUserSaveLoading(false);
    }
  };

  const patchSave = (patch: Partial<SaveData>) => {
    setUserSave((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleSaveUser = async () => {
    if (!selectedUser || !userSave) return;
    setBusy('save-user');
    try {
      const result = await apiAdminUpdateUserSave(selectedUser.id, normalizeSave(userSave));
      const nextSave = normalizeSave(result.save);
      setUserSave(nextSave);
      setRawJson(JSON.stringify(nextSave, null, 2));
      if (selectedUser.id === currentUser.id) {
        onOwnSaveUpdated(result.save, result.updatedAt);
      }
      await refreshUsers();
      notify(`已儲存「${selectedUser.username}」的帳號存檔`);
    } catch (error) {
      notify(`儲存帳號存檔失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleRoleChange = async (role: UserRole) => {
    if (!selectedUser) return;
    setBusy('change-role');
    try {
      const updated = await apiAdminSetUserRole(selectedUser.id, role);
      const merged = { ...selectedUser, ...updated };
      setSelectedUser(merged);
      setUsers((prev) => prev.map((row) => (row.id === merged.id ? { ...row, ...merged } : row)));
      notify(`已將「${selectedUser.username}」設為${role === 'admin' ? '管理員' : '玩家'}`);
    } catch (error) {
      notify(`變更角色失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleResetPassword = async () => {
    if (!selectedUser) return;
    if (resetPassword.length < 6 || resetPassword.length > 128) {
      notify('密碼長度必須為 6 至 128 個字元', 'err');
      return;
    }
    setBusy('reset-password');
    try {
      await apiAdminResetUserPassword(selectedUser.id, resetPassword);
      setResetOpen(false);
      setResetPassword('');
      notify(`已重設「${selectedUser.username}」的密碼`);
    } catch (error) {
      notify(`重設密碼失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleForceLogout = async () => {
    if (!selectedUser) return;
    if (!window.confirm(`確定要強制登出「${selectedUser.username}」的所有裝置嗎？`)) return;
    setBusy('force-logout');
    try {
      await apiAdminLogoutAllUser(selectedUser.id);
      notify(`已強制登出「${selectedUser.username}」`);
    } catch (error) {
      notify(`強制登出失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUser || selectedUser.id === currentUser.id) return;
    if (!window.confirm(`確定要永久刪除帳號「${selectedUser.username}」嗎？此操作無法復原。`)) {
      return;
    }
    setBusy('delete-user');
    try {
      await apiAdminDeleteUser(selectedUser.id);
      setUsers((prev) => prev.filter((row) => row.id !== selectedUser.id));
      setSelectedUser(null);
      setUserSave(null);
      notify(`已刪除帳號「${selectedUser.username}」`);
    } catch (error) {
      notify(`刪除帳號失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateUser = async () => {
    if (!createUsername.trim() || createPassword.length < 6 || createPassword.length > 128) {
      notify('請輸入使用者名稱，密碼長度必須為 6 至 128 個字元', 'err');
      return;
    }
    setBusy('create-user');
    try {
      const created = await apiAdminCreateUser(
        createUsername.trim(),
        createPassword,
        createRole,
      );
      setUsers((prev) => [...prev, created]);
      setCreateOpen(false);
      setCreateUsername('');
      setCreatePassword('');
      setCreateRole('user');
      notify(`已建立帳號「${created.username}」`);
      await openUser(created);
    } catch (error) {
      notify(`建立帳號失敗：${readErrorMessage(error)}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  const applyUnlockSaga = (prefixes: string[], extraCodes: string[] = []) => {
    setUserSave((prev) => {
      if (!prev) return prev;
      const clearedStages = { ...prev.clearedStages };
      const treasures = { ...prev.treasures };
      const codes: string[] = [...extraCodes];
      for (const prefix of prefixes) {
        for (let index = 0; index < 48; index++) {
          if (prefix === 'eoc2' && index === 47) codes.push('stage49');
          else if (prefix === 'eoc3' && index === 47) codes.push('stage50');
          else codes.push(`${prefix}-${String(index).padStart(2, '0')}`);
        }
      }
      for (const code of codes) {
        clearedStages[code] = Math.max(1, clearedStages[code] ?? 0);
        treasures[code] = 3;
      }
      return { ...prev, clearedStages, treasures };
    });
    notify('已套用章节解鎖與全金寶');
  };

  const applyMaxTech = () => {
    setUserSave((prev) => {
      if (!prev) return prev;
      const tech = { ...prev.tech };
      const techPlus = { ...prev.techPlus };
      for (const meta of TECH_META) {
        tech[meta.key] = meta.maxLv;
        techPlus[meta.key] = meta.maxPlus;
      }
      return { ...prev, tech, techPlus };
    });
    notify('已將全部基礎科技升至滿級 (Lv.20+10)');
  };

  const applySandbox = () => {
    if (!selectedUser) return;
    const sandbox = createSandboxSave();
    sandbox.sandboxMode = selectedUser.role === 'admin';
    setUserSave(sandbox);
    setRawJson(JSON.stringify(sandbox, null, 2));
    notify(
      sandbox.sandboxMode
        ? '已套用沙盒滿配存檔'
        : '已套用沙盒存檔（玩家帳號不啟用沙盒模式）',
    );
  };

  const applyDefault = () => {
    const next = createDefaultSave();
    setUserSave(next);
    setRawJson(JSON.stringify(next, null, 2));
    notify('已重置為零起步開荒檔（尚未儲存）');
  };

  const filteredItems = useMemo(() => {
    const all = itemsReq.data ?? [];
    if (itemCategory === 'all') return all;
    return all.filter((item) => itemFilterGroup(item) === itemCategory);
  }, [itemCategory, itemsReq.data]);

  const adjustItemCategory = (mode: 'add10' | 'add50' | 'zero') => {
    setUserSave((prev) => {
      if (!prev) return prev;
      const items = { ...prev.items };
      for (const item of filteredItems) {
        if (mode === 'zero') {
          items[item.id] = 0;
        } else {
          const delta = mode === 'add10' ? 10 : 50;
          items[item.id] = clampInt((items[item.id] ?? 0) + delta, 0, 9999);
        }
      }
      return { ...prev, items };
    });
  };

  const ownedSet = useMemo(() => new Set(userSave?.unlockedAssetIds ?? []), [userSave?.unlockedAssetIds]);

  const baseFilteredUnits = useMemo(() => {
    const query = unitSearch.trim().toLowerCase();
    return (unitsReq.data ?? []).filter((unit) => {
      if (unitRarity !== 'all' && unit.rarity !== unitRarity) return false;
      if (!query) return true;
      return (
        String(unit.assetId).includes(query) ||
        String(unit.id).includes(query) ||
        unit.name.toLowerCase().includes(query)
      );
    });
  }, [unitRarity, unitSearch, unitsReq.data]);

  const filteredUnits = useMemo(() => {
    return baseFilteredUnits.filter((unit) => {
      const owned = ownedSet.has(unit.assetId);
      if (unitOwnership === 'owned') return owned;
      if (unitOwnership === 'unowned') return !owned;
      return true;
    });
  }, [baseFilteredUnits, ownedSet, unitOwnership]);

  const pageCount = Math.max(1, Math.ceil(filteredUnits.length / PAGE_SIZE));
  const safePage = Math.min(unitPage, pageCount - 1);
  const pageUnits = filteredUnits.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  useEffect(() => {
    setUnitPage(0);
  }, [unitSearch, unitRarity, unitOwnership]);

  const toggleOwned = (unit: Unit) => {
    setUserSave((prev) => {
      if (!prev) return prev;
      const owned = prev.unlockedAssetIds.includes(unit.assetId);
      if (owned) {
        return {
          ...prev,
          unlockedAssetIds: prev.unlockedAssetIds.filter((assetId) => assetId !== unit.assetId),
        };
      }
      const unlockedAssetIds = [...prev.unlockedAssetIds, unit.assetId].sort((a, b) => a - b);
      return {
        ...prev,
        unlockedAssetIds,
        catLevels: { ...prev.catLevels, [unit.assetId]: prev.catLevels[unit.assetId] ?? 1 },
        catPlusLevels: {
          ...prev.catPlusLevels,
          [unit.assetId]: prev.catPlusLevels[unit.assetId] ?? 0,
        },
        catForms: { ...prev.catForms, [unit.assetId]: prev.catForms[unit.assetId] ?? 0 },
      };
    });
  };

  const unlockBasicCats = () => {
    setUserSave((prev) => {
      if (!prev) return prev;
      const basics = (unitsReq.data ?? []).filter((unit) => unit.rarity === 'normal');
      const unlockedAssetIds = [...prev.unlockedAssetIds];
      const catLevels = { ...prev.catLevels };
      const catPlusLevels = { ...prev.catPlusLevels };
      const catForms = { ...prev.catForms };
      for (const unit of basics) {
        if (!unlockedAssetIds.includes(unit.assetId)) unlockedAssetIds.push(unit.assetId);
        catLevels[unit.assetId] = 20;
        catPlusLevels[unit.assetId] = 10;
        catForms[unit.assetId] = Math.max(0, catForms[unit.assetId] ?? 0);
      }
      unlockedAssetIds.sort((a, b) => a - b);
      return { ...prev, unlockedAssetIds, catLevels, catPlusLevels, catForms };
    });
    notify('已解鎖全基本貓並設為 Lv.20+10');
  };

  const unlockFilteredUnits = () => {
    setUserSave((prev) => {
      if (!prev) return prev;
      const unlockedAssetIds = [...prev.unlockedAssetIds];
      const catLevels = { ...prev.catLevels };
      const catPlusLevels = { ...prev.catPlusLevels };
      const catForms = { ...prev.catForms };
      for (const unit of baseFilteredUnits) {
        if (!unlockedAssetIds.includes(unit.assetId)) unlockedAssetIds.push(unit.assetId);
        if (catLevels[unit.assetId] === undefined) catLevels[unit.assetId] = 1;
        if (catPlusLevels[unit.assetId] === undefined) catPlusLevels[unit.assetId] = 0;
        if (catForms[unit.assetId] === undefined) catForms[unit.assetId] = 0;
      }
      unlockedAssetIds.sort((a, b) => a - b);
      return { ...prev, unlockedAssetIds, catLevels, catPlusLevels, catForms };
    });
    notify(`已解鎖篩選結果中的 ${baseFilteredUnits.length} 位角色`);
  };

  const handleApplyRawJson = () => {
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const next = normalizeSave(parsed);
      setUserSave(next);
      setRawJson(JSON.stringify(next, null, 2));
      notify('已套用原始 JSON 到編輯器');
    } catch (error) {
      notify(`JSON 解析失敗：${readErrorMessage(error)}`, 'err');
    }
  };

  const handleCopyRawJson = () => {
    void copyText(rawJson).then((ok) => {
      notify(ok ? '已複製帳號存檔 JSON' : '複製失敗，請手動選取內容', ok ? 'ok' : 'err');
    });
  };

  return (
    <div className="bc-admin-accounts-layout">
      <aside className="bc-admin-sidebar bc-admin-sidebar--accounts">
        <div className="bc-admin-sidebar-scroll">
          <div className="bc-admin-side-actions">
            <button
              type="button"
              className="bc-admin-btn bc-admin-btn--gold"
              onClick={() => {
                setCreateUsername('');
                setCreatePassword('');
                setCreateRole('user');
                setCreateOpen(true);
              }}
            >
              + 新增帳號
            </button>
            <button
              type="button"
              className="bc-admin-btn"
              disabled={userListLoading}
              onClick={() => void refreshUsers()}
            >
              重新整理
            </button>
          </div>
          <input
            type="search"
            className="bc-admin-input bc-admin-search"
            placeholder="搜尋使用者名稱…"
            value={userSearch}
            onChange={(event) => setUserSearch(event.target.value)}
          />
          <div className="bc-admin-side-heading">
            <span>帳號列表</span>
            <span className="bc-admin-count-badge">{filteredUsers.length}</span>
          </div>
          <div className="bc-admin-user-list">
            {userListLoading ? <div className="bc-admin-empty-line">載入中…</div> : null}
            {!userListLoading && userListError ? (
              <div className="bc-admin-error-line">無法取得帳號：{userListError}</div>
            ) : null}
            {!userListLoading && !userListError && filteredUsers.length === 0 ? (
              <div className="bc-admin-empty-line">找不到帳號</div>
            ) : null}
            {filteredUsers.map((user) => {
              const summary = user.summary;
              return (
                <button
                  key={user.id}
                  type="button"
                  className={`bc-admin-user-item ${
                    selectedUser?.id === user.id ? 'is-selected' : ''
                  }`}
                  onClick={() => void openUser(user)}
                >
                  <span className="bc-admin-user-item-head">
                    <span className="bc-admin-user-item-name">{user.username}</span>
                    <span
                      className={`bc-admin-pill ${
                        user.role === 'admin' ? 'bc-admin-pill--gold' : 'bc-admin-pill--slate'
                      }`}
                    >
                      {user.role === 'admin' ? '管理員' : '玩家'}
                    </span>
                  </span>
                  <span className="bc-admin-user-summary">
                    <span>XP {fmtNumber(summary?.xp)}</span>
                    <span>罐頭 {fmtNumber(summary?.catfood)}</span>
                    <span>角色 {fmtNumber(summary?.unlockedCount)}</span>
                    <span>通關 {fmtNumber(summary?.clearedCount)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      <section className="bc-admin-workspace">
        {!selectedUser ? (
          <div className="bc-admin-empty-state">
            <span className="bc-admin-empty-icon">🐾</span>
            <h2>選擇一個帳號開始管理</h2>
            <p>從左側列表點擊玩家，即可檢視與編輯他的存檔、道具與貓咪練度。</p>
          </div>
        ) : (
          <>
            <div className="bc-admin-userbar">
              <div className="bc-admin-userbar-identity">
                <span className="bc-admin-userbar-avatar">
                  {selectedUser.username.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <div className="bc-admin-userbar-name">{selectedUser.username}</div>
                  <div className="bc-admin-userbar-meta">
                    <span
                      className={`bc-admin-pill ${
                        selectedUser.role === 'admin'
                          ? 'bc-admin-pill--gold'
                          : 'bc-admin-pill--slate'
                      }`}
                    >
                      {selectedUser.role === 'admin' ? '管理員' : '玩家'}
                    </span>
                    {userSave ? (
                      <span className="bc-admin-rank-pill">RANK {computeUserRank(userSave)}</span>
                    ) : null}
                    <span className="bc-admin-user-id">UID #{selectedUser.id}</span>
                  </div>
                </div>
              </div>
              <div className="bc-admin-userbar-actions">
                <label className="bc-admin-inline-select">
                  <span>角色</span>
                  <select
                    className="bc-admin-select"
                    value={selectedUser.role}
                    disabled={busy === 'change-role'}
                    onChange={(event) => void handleRoleChange(event.target.value as UserRole)}
                  >
                    <option value="user">玩家</option>
                    <option value="admin">管理員</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="bc-admin-btn bc-admin-btn--small"
                  onClick={() => {
                    setResetPassword('');
                    setResetOpen(true);
                  }}
                >
                  重設密碼
                </button>
                <button
                  type="button"
                  className="bc-admin-btn bc-admin-btn--small"
                  disabled={busy === 'force-logout'}
                  onClick={() => void handleForceLogout()}
                >
                  強制登出
                </button>
                <button
                  type="button"
                  className="bc-admin-btn bc-admin-btn--small bc-admin-btn--danger"
                  disabled={selectedUser.id === currentUser.id || busy === 'delete-user'}
                  title={
                    selectedUser.id === currentUser.id ? '不能刪除目前登入的帳號' : '刪除帳號'
                  }
                  onClick={() => void handleDeleteUser()}
                >
                  刪除帳號
                </button>
                <button
                  type="button"
                  className="bc-admin-btn bc-admin-btn--gold bc-admin-save-user"
                  disabled={!userSave || busy === 'save-user'}
                  onClick={() => void handleSaveUser()}
                >
                  {busy === 'save-user' ? '儲存中…' : '儲存帳號存檔'}
                </button>
              </div>
            </div>

            <div className="bc-admin-subtabs">
              <button
                type="button"
                className={accountSubTab === 'basics' ? 'is-active' : ''}
                onClick={() => setAccountSubTab('basics')}
              >
                基礎資源與進度
              </button>
              <button
                type="button"
                className={accountSubTab === 'items' ? 'is-active' : ''}
                onClick={() => setAccountSubTab('items')}
              >
                道具與素材 ({itemsReq.data?.length ?? 61}種)
              </button>
              <button
                type="button"
                className={accountSubTab === 'units' ? 'is-active' : ''}
                onClick={() => setAccountSubTab('units')}
              >
                貓咪角色與練度 ({unitsReq.data?.length ?? 888}隻)
              </button>
              <button
                type="button"
                className={accountSubTab === 'json' ? 'is-active' : ''}
                onClick={() => {
                  if (userSave) setRawJson(JSON.stringify(userSave, null, 2));
                  setAccountSubTab('json');
                }}
              >
                原始 JSON
              </button>
            </div>

            <div className="bc-admin-user-scroll">
              {userSaveLoading ? <div className="bc-admin-empty-line">讀取存檔中…</div> : null}
              {!userSave && !userSaveLoading ? (
                <div className="bc-admin-error-line">此帳號目前沒有可讀取的存檔。</div>
              ) : null}

              {userSave && accountSubTab === 'basics' ? (
                <>
                  <section className="bc-admin-card">
                    <div className="bc-admin-card-head">
                      <h2>基礎資源與進度</h2>
                      <span className="bc-admin-card-note">Resources & Progression</span>
                    </div>
                    <div className="bc-admin-resource-grid">
                      <NumberControl
                        label="經驗值 XP"
                        value={userSave.xp}
                        onChange={(xp) => patchSave({ xp })}
                        quick={[1000, 10000]}
                      />
                      <NumberControl
                        label="貓罐頭"
                        value={userSave.catfood}
                        onChange={(catfood) => patchSave({ catfood })}
                        quick={[100, 1000]}
                      />
                      <NumberControl
                        label="本能點數 NP"
                        value={userSave.np}
                        onChange={(np) => patchSave({ np })}
                        quick={[10, 100]}
                      />
                      <NumberControl
                        label="統率力"
                        value={userSave.energy}
                        onChange={(energy) => patchSave({ energy })}
                        quick={[10, 100]}
                      />
                      <NumberControl
                        label="首領旗"
                        value={userSave.leadership}
                        onChange={(leadership) => patchSave({ leadership })}
                        quick={[1, 10]}
                      />
                      <NumberControl
                        label="銀券"
                        suffix="normalTickets"
                        value={userSave.normalTickets}
                        onChange={(normalTickets) => patchSave({ normalTickets })}
                        quick={[1, 10]}
                      />
                      <NumberControl
                        label="金券"
                        suffix="rareTickets"
                        value={userSave.rareTickets}
                        onChange={(rareTickets) => patchSave({ rareTickets })}
                        quick={[1, 10]}
                      />
                      <NumberControl
                        label="白金券"
                        suffix="platinumTickets"
                        value={userSave.platinumTickets}
                        onChange={(platinumTickets) => patchSave({ platinumTickets })}
                        quick={[1, 5]}
                      />
                      <NumberControl
                        label="加碼多多 Lv"
                        value={userSave.gamatoto.level}
                        min={1}
                        max={60}
                        onChange={(level) =>
                          patchSave({ gamatoto: { ...userSave.gamatoto, level } })
                        }
                        quick={[1, 10]}
                      />
                      <NumberControl
                        label="隊員數"
                        suffix="0 ~ 10"
                        value={userSave.gamatoto.helpers}
                        min={0}
                        max={10}
                        onChange={(helpers) =>
                          patchSave({ gamatoto: { ...userSave.gamatoto, helpers } })
                        }
                        quick={[1]}
                      />
                      <NumberControl
                        label="貓咪神社累計 XP"
                        value={userSave.shrineXp}
                        onChange={(shrineXp) => patchSave({ shrineXp })}
                        quick={[5000, 50000]}
                      />
                      <div className="bc-admin-checkbox-stack">
                        <label className="bc-admin-check">
                          <input
                            type="checkbox"
                            checked={userSave.freeBabyBoomUsed}
                            onChange={(event) =>
                              patchSave({ freeBabyBoomUsed: event.target.checked })
                            }
                          />
                          <span>免費神速出擊已用</span>
                        </label>
                        <label
                          className={`bc-admin-check ${
                            selectedUser.role !== 'admin' ? 'is-disabled' : ''
                          }`}
                          title={
                            selectedUser.role !== 'admin'
                              ? '沙盒模式僅限管理員帳號啟用'
                              : '啟用沙盒模式'
                          }
                        >
                          <input
                            type="checkbox"
                            checked={userSave.sandboxMode}
                            disabled={selectedUser.role !== 'admin'}
                            onChange={(event) =>
                              patchSave({ sandboxMode: event.target.checked })
                            }
                          />
                          <span>沙盒模式</span>
                        </label>
                        {selectedUser.role !== 'admin' ? (
                          <small className="bc-admin-hint">玩家帳號不可啟用沙盒模式</small>
                        ) : null}
                      </div>
                    </div>
                  </section>

                  <section className="bc-admin-card">
                    <div className="bc-admin-card-head">
                      <h2>一鍵進度快捷工具</h2>
                      <span className="bc-admin-card-note">One-click Boosters</span>
                    </div>
                    <div className="bc-admin-quick-tools">
                      <button
                        type="button"
                        className="bc-admin-btn"
                        onClick={() => applyUnlockSaga(['eoc1', 'eoc2', 'eoc3'], ['stage49', 'stage50'])}
                      >
                        解鎖世界1~3 + 全金寶
                      </button>
                      <button
                        type="button"
                        className="bc-admin-btn"
                        onClick={() => applyUnlockSaga(['itf1', 'itf2', 'itf3'])}
                      >
                        解鎖未來1~3 + 全金寶
                      </button>
                      <button
                        type="button"
                        className="bc-admin-btn"
                        onClick={() => applyUnlockSaga(['cotc1', 'cotc2', 'cotc3'])}
                      >
                        解鎖宇宙1~3 + 全金寶
                      </button>
                      <button type="button" className="bc-admin-btn" onClick={applyMaxTech}>
                        全部基礎科技滿級 (Lv.20+10)
                      </button>
                      <button type="button" className="bc-admin-btn" onClick={applySandbox}>
                        套用沙盒滿配存檔
                      </button>
                      <button type="button" className="bc-admin-btn bc-admin-btn--danger" onClick={applyDefault}>
                        重置為零起步開荒檔
                      </button>
                    </div>
                    <p className="bc-admin-muted-note">
                      快捷工具只會修改目前編輯器內容，仍需按右上角「儲存帳號存檔」才會寫入伺服器。
                    </p>
                  </section>
                </>
              ) : null}

              {userSave && accountSubTab === 'items' ? (
                <section className="bc-admin-card">
                  <div className="bc-admin-card-head">
                    <h2>道具與素材</h2>
                    <span className="bc-admin-card-note">共 {itemsReq.data?.length ?? 0} 種</span>
                  </div>
                  <div className="bc-admin-pill-row bc-admin-item-filters">
                    {ITEM_CATEGORY_FILTERS.map((category) => (
                      <button
                        key={category.key}
                        type="button"
                        className={`bc-admin-filter-pill ${
                          itemCategory === category.key ? 'is-active' : ''
                        }`}
                        onClick={() => setItemCategory(category.key)}
                      >
                        {category.label}
                      </button>
                    ))}
                    <span className="bc-admin-toolbar-spacer" />
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--small"
                      onClick={() => adjustItemCategory('add10')}
                    >
                      當前分類 +10
                    </button>
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--small"
                      onClick={() => adjustItemCategory('add50')}
                    >
                      當前分類 +50
                    </button>
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--small bc-admin-btn--danger"
                      onClick={() => adjustItemCategory('zero')}
                    >
                      當前分類歸零
                    </button>
                  </div>
                  <div className="bc-admin-item-grid">
                    {filteredItems.map((item) => (
                      <div className="bc-admin-item-card" key={item.id}>
                        <div className="bc-admin-item-head">
                          {item.icon ? (
                            <ItemIcon src={item.icon} alt={item.name} size={28} />
                          ) : (
                            <span className="bc-admin-item-icon-fallback">?</span>
                          )}
                          <span className="bc-admin-item-name" title={item.name}>
                            {item.name}
                          </span>
                          <span className="bc-admin-item-id">#{item.id}</span>
                        </div>
                        <div className="bc-admin-item-controls">
                          <input
                            type="number"
                            className="bc-admin-input bc-admin-input--item"
                            min={0}
                            max={9999}
                            value={userSave.items[item.id] ?? 0}
                            onChange={(event) => {
                              const next = clampInt(Number(event.target.value), 0, 9999);
                              setUserSave((prev) =>
                                prev
                                  ? { ...prev, items: { ...prev.items, [item.id]: next } }
                                  : prev,
                              );
                            }}
                          />
                          <button
                            type="button"
                            className="bc-admin-mini-btn"
                            onClick={() =>
                              setUserSave((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: {
                                        ...prev.items,
                                        [item.id]: Math.max(0, (prev.items[item.id] ?? 0) - 1),
                                      },
                                    }
                                  : prev,
                              )
                            }
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            className="bc-admin-mini-btn"
                            onClick={() =>
                              setUserSave((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: {
                                        ...prev.items,
                                        [item.id]: clampInt((prev.items[item.id] ?? 0) + 10, 0, 9999),
                                      },
                                    }
                                  : prev,
                              )
                            }
                          >
                            +10
                          </button>
                          <button
                            type="button"
                            className="bc-admin-mini-btn"
                            onClick={() =>
                              setUserSave((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: {
                                        ...prev.items,
                                        [item.id]: clampInt((prev.items[item.id] ?? 0) + 50, 0, 9999),
                                      },
                                    }
                                  : prev,
                              )
                            }
                          >
                            +50
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {userSave && accountSubTab === 'units' ? (
                <section className="bc-admin-card">
                  <div className="bc-admin-card-head">
                    <h2>貓咪角色與練度</h2>
                    <span className="bc-admin-card-note">
                      已持有 {userSave.unlockedAssetIds.length} / {unitsReq.data?.length ?? 0}
                    </span>
                  </div>
                  <div className="bc-admin-unit-toolbar">
                    <input
                      type="search"
                      className="bc-admin-input"
                      placeholder="搜尋角色 ID / 名稱…"
                      value={unitSearch}
                      onChange={(event) => setUnitSearch(event.target.value)}
                    />
                    <select
                      className="bc-admin-select"
                      aria-label="角色稀有度篩選"
                      value={unitRarity}
                      onChange={(event) => setUnitRarity(event.target.value)}
                    >
                      <option value="all">全部</option>
                      {UNIT_RARITIES.map((rarity) => (
                        <option key={rarity.value} value={rarity.value}>
                          {rarity.label}
                        </option>
                      ))}
                    </select>
                    <select
                      className="bc-admin-select"
                      aria-label="角色持有狀態篩選"
                      value={unitOwnership}
                      onChange={(event) =>
                        setUnitOwnership(event.target.value as 'all' | 'owned' | 'unowned')
                      }
                    >
                      <option value="all">全部</option>
                      <option value="owned">已持有</option>
                      <option value="unowned">未持有</option>
                    </select>
                    <button type="button" className="bc-admin-btn bc-admin-btn--small" onClick={unlockBasicCats}>
                      解鎖全基本貓 Lv.20+10
                    </button>
                    <button type="button" className="bc-admin-btn bc-admin-btn--small" onClick={unlockFilteredUnits}>
                      解鎖篩選結果全部角色
                    </button>
                  </div>

                  <div className="bc-admin-unit-grid">
                    {pageUnits.map((unit) => {
                      const owned = ownedSet.has(unit.assetId);
                      const maxForms = Math.max(1, unit.forms.length);
                      const formIndex = Math.min(maxForms - 1, userSave.catForms[unit.assetId] ?? 0);
                      return (
                        <div
                          key={unit.assetId}
                          className={`bc-admin-unit-card ${owned ? '' : 'is-unowned'}`}
                        >
                          <div className="bc-admin-unit-head">
                            {unit.icon ? (
                              <UnitIcon
                                src={unit.icon}
                                alt={unit.name}
                                width={42}
                                height={33}
                                className="bc-admin-unit-icon"
                              />
                            ) : (
                              <span className="bc-admin-unit-icon-fallback">
                                #{unit.id}
                              </span>
                            )}
                            <div className="bc-admin-unit-identity">
                              <span className="bc-admin-unit-name" title={unit.name}>
                                #{unit.id} {unit.name}
                              </span>
                              <span className="bc-admin-unit-rarity">
                                {RARITY_LABEL[unit.rarity] ?? unit.rarityLabel}
                              </span>
                            </div>
                            <button
                              type="button"
                              className={`bc-admin-btn bc-admin-btn--tiny ${
                                owned ? 'bc-admin-btn--gold' : ''
                              }`}
                              onClick={() => toggleOwned(unit)}
                            >
                              {owned ? '已持有' : '未持有'}
                            </button>
                          </div>
                          <div className="bc-admin-unit-controls">
                            <label className="bc-admin-unit-control">
                              <span>Level</span>
                              <input
                                type="number"
                                className="bc-admin-input"
                                min={1}
                                max={60}
                                value={userSave.catLevels[unit.assetId] ?? 1}
                                onChange={(event) =>
                                  setUserSave((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          catLevels: {
                                            ...prev.catLevels,
                                            [unit.assetId]: clampInt(
                                              Number(event.target.value),
                                              1,
                                              60,
                                            ),
                                          },
                                        }
                                      : prev,
                                  )
                                }
                              />
                            </label>
                            <label className="bc-admin-unit-control">
                              <span>Plus</span>
                              <input
                                type="number"
                                className="bc-admin-input"
                                min={0}
                                max={90}
                                value={userSave.catPlusLevels[unit.assetId] ?? 0}
                                onChange={(event) =>
                                  setUserSave((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          catPlusLevels: {
                                            ...prev.catPlusLevels,
                                            [unit.assetId]: clampInt(
                                              Number(event.target.value),
                                              0,
                                              90,
                                            ),
                                          },
                                        }
                                      : prev,
                                  )
                                }
                              />
                            </label>
                            <label className="bc-admin-unit-control">
                              <span>Form</span>
                              <select
                                className="bc-admin-select"
                                value={formIndex + 1}
                                onChange={(event) =>
                                  setUserSave((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          catForms: {
                                            ...prev.catForms,
                                            [unit.assetId]: Number(event.target.value) - 1,
                                          },
                                        }
                                      : prev,
                                  )
                                }
                              >
                                {Array.from({ length: maxForms }, (_, index) => (
                                  <option key={index} value={index + 1}>
                                    {index + 1}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <div className="bc-admin-unit-footer">
                            {maxForms >= 3 ? (
                              <label className="bc-admin-check">
                                <input
                                  type="checkbox"
                                  checked={Boolean(userSave.evolvedTrueForms[unit.assetId])}
                                  onChange={(event) =>
                                    setUserSave((prev) => {
                                      if (!prev) return prev;
                                      const evolvedTrueForms = { ...prev.evolvedTrueForms };
                                      if (event.target.checked) {
                                        evolvedTrueForms[unit.assetId] = true;
                                      } else {
                                        delete evolvedTrueForms[unit.assetId];
                                      }
                                      return {
                                        ...prev,
                                        evolvedTrueForms,
                                        catForms: {
                                          ...prev.catForms,
                                          [unit.assetId]: event.target.checked
                                            ? Math.max(prev.catForms[unit.assetId] ?? 0, 2)
                                            : prev.catForms[unit.assetId] ?? 0,
                                        },
                                      };
                                    })
                                  }
                                />
                                <span>三階已進化</span>
                              </label>
                            ) : (
                              <span className="bc-admin-muted-note">無三階</span>
                            )}
                            <span className="bc-admin-toolbar-spacer" />
                            <button
                              type="button"
                              className="bc-admin-btn bc-admin-btn--tiny"
                              onClick={() => {
                                setUserSave((prev) =>
                                  prev
                                    ? { ...prev, storage: [...prev.storage, unit.assetId] }
                                    : prev,
                                );
                                notify(`已將「${unit.name}」加入儲藏庫`);
                              }}
                            >
                              + 儲藏庫
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="bc-admin-pagination">
                    <span>
                      第 {safePage + 1} / {pageCount} 頁・共 {filteredUnits.length} 隻
                    </span>
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--small"
                      disabled={safePage === 0}
                      onClick={() => setUnitPage(Math.max(0, safePage - 1))}
                    >
                      上一頁
                    </button>
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--small"
                      disabled={safePage >= pageCount - 1}
                      onClick={() => setUnitPage(Math.min(pageCount - 1, safePage + 1))}
                    >
                      下一頁
                    </button>
                  </div>
                </section>
              ) : null}

              {userSave && accountSubTab === 'json' ? (
                <section className="bc-admin-card">
                  <div className="bc-admin-card-head">
                    <h2>原始 JSON</h2>
                    <span className="bc-admin-card-note">Advanced Save Editing</span>
                  </div>
                  <p className="bc-admin-muted-note">
                    可直接編輯完整存檔 JSON。套用時會經由 normalizeSave 驗證並補齊缺少欄位。
                  </p>
                  <textarea
                    className="bc-admin-textarea bc-admin-json-input"
                    value={rawJson}
                    onChange={(event) => setRawJson(event.target.value)}
                    spellCheck={false}
                  />
                  <div className="bc-admin-modal-actions">
                    <button type="button" className="bc-admin-btn" onClick={handleCopyRawJson}>
                      複製 JSON
                    </button>
                    <button
                      type="button"
                      className="bc-admin-btn bc-admin-btn--gold"
                      onClick={handleApplyRawJson}
                    >
                      套用到編輯器
                    </button>
                  </div>
                </section>
              ) : null}
            </div>
          </>
        )}
      </section>

      {createOpen ? (
        <AdminModal title="新增帳號" onClose={() => setCreateOpen(false)} width={480}>
          <div className="bc-admin-form-stack">
            <Field label="使用者名稱">
              <input
                type="text"
                className="bc-admin-input"
                value={createUsername}
                autoFocus
                onChange={(event) => setCreateUsername(event.target.value)}
              />
            </Field>
            <Field label="密碼" hint="6 至 128 個字元">
              <input
                type="password"
                className="bc-admin-input"
                value={createPassword}
                onChange={(event) => setCreatePassword(event.target.value)}
              />
            </Field>
            <Field label="角色">
              <select
                className="bc-admin-select"
                value={createRole}
                onChange={(event) => setCreateRole(event.target.value as UserRole)}
              >
                <option value="user">玩家</option>
                <option value="admin">管理員</option>
              </select>
            </Field>
            <div className="bc-admin-modal-actions">
              <button type="button" className="bc-admin-btn" onClick={() => setCreateOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="bc-admin-btn bc-admin-btn--gold"
                disabled={busy === 'create-user'}
                onClick={() => void handleCreateUser()}
              >
                {busy === 'create-user' ? '建立中…' : '建立帳號'}
              </button>
            </div>
          </div>
        </AdminModal>
      ) : null}

      {resetOpen && selectedUser ? (
        <AdminModal
          title={`重設密碼 · ${selectedUser.username}`}
          onClose={() => setResetOpen(false)}
          width={440}
        >
          <div className="bc-admin-form-stack">
            <Field label="新密碼" hint="6 至 128 個字元">
              <input
                type="password"
                className="bc-admin-input"
                value={resetPassword}
                autoFocus
                onChange={(event) => setResetPassword(event.target.value)}
              />
            </Field>
            <div className="bc-admin-modal-actions">
              <button type="button" className="bc-admin-btn" onClick={() => setResetOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="bc-admin-btn bc-admin-btn--gold"
                disabled={busy === 'reset-password'}
                onClick={() => void handleResetPassword()}
              >
                {busy === 'reset-password' ? '重設中…' : '確認重設'}
              </button>
            </div>
          </div>
        </AdminModal>
      ) : null}
    </div>
  );
}


function OpsAuditTab({
  active,
  notify,
}: {
  active: boolean;
  notify: (message: string, tone?: ToastTone) => void;
}) {
  const [logs, setLogs] = useState<AdminAuditLogRow[]>([]);
  const [loading, setLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      setLogs(await apiAdminAuditLogs());
    } catch (err) {
      notify(err instanceof Error ? err.message : '無法讀取審計日誌', 'err');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (active) void loadLogs();
  }, [active, loadLogs]);

  return (
    <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16, height: '100%', overflow: 'auto' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '14px 18px',
          borderRadius: 12,
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.1)',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>SQLite 線上一致性熱備份</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, opacity: 0.78 }}>
            使用 SQLite VACUUM INTO 生成完整快照，包含帳號、雲端存檔、歷史快照、自訂關卡與審計日誌，下載不鎖表。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a
            href={ADMIN_DB_BACKUP_URL}
            download
            className="bc-admin-btn bc-admin-btn--gold"
            style={{ textDecoration: 'none' }}
          >
            下載資料庫備份 (.sqlite)
          </a>
          <button
            type="button"
            className="bc-admin-btn"
            disabled={loading}
            onClick={() => void loadLogs()}
          >
            {loading ? '讀取中…' : '重新整理日誌'}
          </button>
        </div>
      </div>

      <div
        style={{
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.1)',
          background: 'rgba(0,0,0,0.22)',
          overflow: 'auto',
          flex: 1,
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)' }}>
              <th style={{ padding: '10px 12px' }}>時間</th>
              <th style={{ padding: '10px 12px' }}>操作管理員</th>
              <th style={{ padding: '10px 12px' }}>動作</th>
              <th style={{ padding: '10px 12px' }}>目標</th>
              <th style={{ padding: '10px 12px' }}>詳情</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: 18, textAlign: 'center', opacity: 0.7 }}>
                  {loading ? '載入審計日誌中…' : '尚無管理員操作紀錄'}
                </td>
              </tr>
            ) : (
              logs.map((row) => (
                <tr key={row.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', opacity: 0.85 }}>
                    {new Date(row.createdAt).toLocaleString('zh-TW', { hour12: false })}
                  </td>
                  <td style={{ padding: '8px 12px', fontWeight: 700 }}>{row.actorUsername}</td>
                  <td style={{ padding: '8px 12px' }}>
                    <code style={{ padding: '2px 6px', borderRadius: 4, background: 'rgba(245,166,35,0.16)', color: '#ffd479' }}>
                      {row.action}
                    </code>
                  </td>
                  <td style={{ padding: '8px 12px' }}>{row.target || '-'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, opacity: 0.8, maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {JSON.stringify(row.detail)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
