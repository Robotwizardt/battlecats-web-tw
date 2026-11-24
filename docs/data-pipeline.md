# 数据管线（TW 15.7.0）

## 1. 输入

台服 XAPK（`data/apk/bc_tw_15.7.0.xapk`）：

- package: `jp.co.ponos.battlecatstw`
- versionName: `15.7.0`
- versionCode: `1507000`
- SHA-256: `21683c90234692ec2df80bdaaf0f0d7a46ba07e315f003bc1cd315f863f1ebb5`
- XAPK 内 `InstallPack.apk` 的 `assets/` 下是本地加密 pack；`BaseAssets/download_0..35.tsv` 列出全部 36 个 Server 资源包。

## 2. 解密与拉取

1. **本地包**：`npm run data:extract`（`tools/extract_apk.py`）使用 `tbcml` 解密 8 个 `*Local.pack` 到 `data/tw-15.7.0/raw/<pack>/`，并提取 `native/libnative-lib.so`。
2. **Server 包**：`npm run data:fetch-server`（`tools/fetch_server_packs.py`）从 `libnative-lib.so` 读取 TW 36 项下载版本表，拉取并校验 `download_00..35.zip`，使用 `tbcml.core.PackFile` 解密至 `data/tw-15.7.0/raw/Server/`。
3. **构建数据**：`npm run data:build`（`tools/build_data.py`）解析全部 CSV/图集/音频并输出到 `public/data/` 与 `public/assets/`。

## 3. 核心表与索引对齐规则

### 单位与商店（`unitXXX.csv` / `unitbuy.csv` / `unit_level.csv`）
- `unit001.csv`（1-based `cat_id = 1`，「貓咪」）对应 0-based `asset_id = cat_id - 1`（`000_f.*`、`uni000_f00.png`）。
- `unitbuy.csv`（882 行）：导出稀有度、升级费用、`unlockStage`（col 0）、`buyPrice`（col 1）、`unlockType`（col 12：`0` 为关卡/XP、`1` 为 EX 罐头商店 13 只猫）、三阶猫薄荷配方（cols 25..37，283 配方）与四阶终极进化配方（cols 26, 38..48，23 配方）。
- `SkillAcquisition.csv` / `SkillLevel.csv`：导出 188 只猫的本能与 37 只猫的 Lv.60 超本能（`talents.json`）。

### 敌人（`t_unit.csv`）
- 共 794 行，**行 0 与行 1 为全 0 占位行**；有效敌人 **792 个**（`row_idx = 2..793`，`enemy_id = row_idx - 2`）。
- 关卡 CSV 中的敌人编号直接等于 `t_unit.csv` 行号 `row_idx`。

### 全 6,429 关与掉落表（`stage*.csv` / `MapStageData*.csv` / `drop_chara.csv` / `Stage_option.csv`）
- **1-header 格式**：`stage00..47.csv`、`stageW04..06_*.csv`、`stageSpace07..09_*.csv`（行 0 为战场头，行 1+ 为敌波）。
- **2-header 格式**：`stageRN/RNA/RND/DM/RV/RS/RA/RC/RCA/Z/RQ/EX/RSR/L/RH/RB/RR/G/RPR/RT/RM`（行 0 为城号，行 1 为战场头，行 2+ 为敌波）。
- **掉落解码**：`MapStageData*.csv` 行的掉落元组 `(chance, dropId, count)` 中，若 `dropId >= 1000` 查 `drop_chara.csv` 映射到角色 `assetId`（共导出 550 个掉猫关卡）；`dropId == 6` 为额外 XP；其余有效 ID 为道具掉落。
- **出击限制**：`Stage_option.csv` 按 `(mapId, star0based, stageId)` 映射稀有度掩码、最大出击数、仅前排与费用上下限。

### 99 套原版宝物组合（`treasureData0/1/2_*.csv` / `Treasure3_*_tw.csv`）
- 行 11..21 列出 11 套宝物对应的 TW 反向城市索引（`stageId = 45 - rawIdx` 若 `rawIdx <= 45` 否则 `rawIdx`），行 33..43 列出 `effectValue` 与 `effectType`。

### 动态骨骼动画服务（`vite.config.ts`）
- 除打包到 `public/assets/anims/` 的基础动画外，开发服务器内置按需中间件：请求任意 `/assets/anims/cat_XXX_{f|c|s|u}.json` 或 `enemy_XXX_e.json` 时实时合并解析 `ImageDataLocal/Server` 与 `NumberLocal/Server`（兼容 `[modelanim:model2]` / `[modelanim:animation2]` 新格式），实现全 882 猫 × 792 敌零预拷贝按需渲染。

## 4. 生成物清单（`public/data/`）

| 文件 | 内容 |
|---|---|
| `units.json` / `enemies.json` | 882 猫（含商店/三四阶配方/成长曲线）/ 792 敌（含完整战斗技能与图鉴说明） |
| `stages_eoc.json` / `stages_sol.json` / `stages_ul.json` / `stages_zl.json` | 主线 9 章 432 关 / 旧传奇 324 关 / 真传奇 286 关 / 零传奇 217 关 |
| `stages_aku.json` / `stages_tower.json` / `stages_dojo.json` | 魔界 49 关 / 全部 12 座官方高塔 260 层 / 道场 6 关 |
| `stages_catfruit.json` / `stages_events.json` | 猫薄荷 16 关 / 狂乱·大狂乱·XP·超兽精选 |
| `stages_catalog.json` + `stages_packs/*.json` | 轻量化总索引 + 7 个懒加载分片包（4,855 关 / 1,138 地图：袭来/活动/强袭/超兽60/联动/特别） |
| `treasures.json` | 9 章 × 11 套 = 99 套原版宝物组合 |
| `combos.json` / `gacha.json` / `items.json` / `talents.json` | 391 联组 / 4 转蛋池 / 49 道具 / 188 猫本能与超本能 |
| `user_rank.json` / `cannons.json` / `gamatoto.json` / `bgs.json` | 349 级 UR 奖励 / 8 种猫咪砲 30 级配方 / 16 探险区 / 战场渐变背景 |
| `atlases.json` / `anims.json` / `summary.json` | 195 UI 图集 / 核心骨骼目录 / 构建统计汇总 |
