# 数据管线（TW 15.7.0）

## 1. 输入

台服 XAPK：

- package: `jp.co.ponos.battlecatstw`
- versionName: `15.7.0`
- versionCode: `1507000`
- SHA-256: `21683c90234692ec2df80bdaaf0f0d7a46ba07e315f003bc1cd315f863f1ebb5`
- XAPK 内 `InstallPack.apk` 的 `assets/` 下是加密 pack。

## 2. 解密

`tools/extract_apk.py` 用 tbcml：

```python
PackFile.from_pack_file(
    Data(list_bytes),
    Data(pack_bytes),
    CountryCode.TW,
    pack_name,
    GameVersion.from_string("15.7.0"),
)
```

逐文件写 `f.dec_data.to_bytes()` 到 `data/tw-15.7.0/raw/<pack>/<file_name>`。`lib/arm64-v8a/libnative-lib.so` 单独放到 `native/`。

已解出：

| pack | 文件数 | 用途 |
|---|---:|---|
| DataLocal | 8,959 | 猫/敌/关卡/扭蛋/道具/联组等 CSV |
| MapLocal | 1,306 | 地图/关卡资源 |
| UnitLocal | 379 | 单位图标（189 个 `uni` + 189 个 `udi`） |
| resLocal | 1,131 | 本地化文本、说明 |
| ImageLocal | 950 | UI/背景/图集 PNG |
| ImageDataLocal | 9,229 | imgcut / mamodel / maanim（6,323 / 760 / 2,146） |
| DownloadLocal | 6 | 下载页/下载角色占位资源 |
| NumberLocal | 288 | 数字、伤害数字、单位小图 |
| BaseAssets | 234 | 音频 38 个（OGG/CAF，39.5 MB）、HTML/CSS/配置/公告图等 |

## 3. 核心表

### `DataLocal/unitXXX.csv`

老单位 **53 列**，新单位会追加到 **97 / 119 列**（不是社区合并表的 117 列）。tbcml `CatStats(cat_id, CatFormType, raw)` 内部按 110 列索引解析；做完整复刻时要保留原始列数，不能无条件截断。

| index | 字段 |
|---:|---|
| 0 | HP |
| 1 | 击退次数 |
| 2 | 移动速度 |
| 3 | 攻击力 |
| 4 | 攻击间隔（pair frames） |
| 5 | 射程 |
| 6 | 生产费用 |
| 7 | 冷却（pair frames） |
| 8 | 判定起点 |
| 9 | 判定宽度 |
| 10 | 红色目标 |
| 11 | unused |
| 12 | 范围攻击 |
| 13 | 前摇（帧） |
| 14–15 | 图层 |
| 16–22 | 浮/黑/钢/无属性/天/异星/僵尸 |
| 23–109 | 能力、概率、倍率、波动、烈波、本能等 |

### `DataLocal/unitbuy.csv`

882 行，行号 `i` 对应 cat id `i+1`；共 63 列。`UnitBuyData(cat_id, row)` 可解析稀有度（raw[13]）和升级费用（raw[2:12]）。

### `DataLocal/t_unit.csv`

敌人表，794 行（第 0 行占位），793 个敌人；`EnemyStats(enemy_id, raw)` 补到 104 列：

| index | 字段 |
|---:|---|
| 0 | HP |
| 1 | 击退次数 |
| 2 | 速度 |
| 3 | 攻击力 |
| 4 | 攻击间隔（帧） |
| 5 | 射程 |
| 6 | 掉落金钱 |

### 本地化

`resLocal/Unit_Explanation{id}_tw.csv`，文件名**不补零**（`Unit_Explanation1_tw.csv`，不是 `001`）。每行是 `名称|说明|...`，行号对应形态。

`resLocal/Enemyname.tsv`：791 个敌人名（最后 2 个敌人无名称，回退为“敌人 N”）。

### 图集

`ImageDataLocal/imgXXX.imgcut` 的真实格式是：

```
[imgcut]
0
img015.png
397
x,y,w,h,label
x,y,w,h,label
...
```

**没有 id 列**；第一列就是 `x`。`tools/build_data.py` 按顺序生成 `id = 1..n`。

## 4. 生成物

`npm run data:build` 输出：

- `public/data/units.json`：`{ id, name, rarity, rarityLabel, icon, forms[] }`
- `public/data/enemies.json`
- `public/data/atlases.json`：100 个 UI 图集，含每个 cut 的 `x/y/w/h/label`
- `public/data/summary.json`
- `public/assets/ui/*.png`：ImageLocal 全量复制
- `public/assets/units/*.png`：UnitLocal 全量复制

当前只导出了 100 个图集（`img* / gatya* / bg* / mainmenu* / event* / login* / worldmap* / legend* / slot* / scratch* / medal* / mapicon* / reward* / rating* / bubble* / ui*`）。如果后续 UI 需要某个图集，把前缀加入 `build_atlases()` 的 `prefixes` 即可。

## 5. 已知问题

- 单位图标只覆盖 87 只猫：`UnitLocal` 只有 id 54–881 的 189 个 `uni`/`udi` 图标，老单位没有；初版数据页用编号占位。
- 原始 `unitXXX.csv` 的能力字段很多是对象（`Prob`/`Attack`/`Strengthen` 等），`ability_on()` 目前只做展示级布尔化；战斗引擎需要保留概率、倍率、持续时间。
- `summary.counts.enemies` 为 793，不是 794；`t_unit.csv` 第 0 行是占位。
- 台服 15.7.0 已是较新版本，但仍不是日服 16.0.3；升级时按第 6 节做 diff。

## 6. 版本 diff（15.7.0 → 台服 16.x）

1. 解包台服新版本到 `data/tw-16.x/raw`。
2. 逐表比对：
   - `unitXXX.csv` 列数、每列含义
   - `unitbuy.csv` 行数/稀有度
   - `t_unit.csv` 敌人能力字段
   - `MapData_*.csv` / `stage*.csv` schema
   - `GatyaDataSetN1.csv` 池子
   - `ImageDataLocal` 新增 imgcut / mamodel / maanim
   - `resLocal` 新增本地化 key
3. 只对新增机制做 RE；关键函数地址用 Ghidra/Unicorn 重新校验（16.0 偏移会变）。
4. 产出 `docs/16.x-diff.md` 与 `data/tw-16.x`，保留 15.7.0 作为回归基线。
