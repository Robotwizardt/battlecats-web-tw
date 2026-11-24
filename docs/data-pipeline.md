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
2. **Server 包**：`npm run data:fetch-server`（`tools/fetch_server_packs.py`）从 `libnative-lib.so` 读取 TW 36 项下载版本表，通过 CloudFront 签名拉取 `download_00..35.zip` 到 `data/tw-15.7.0/server_zips/`，校验 TSV 内 MD5 后用 `tbcml.core.PackFile` 解密至 `data/tw-15.7.0/raw/Server/`。

## 3. 核心表与索引对齐规则

### `DataLocal/unitXXX.csv`（1-based CSV ↔ 0-based 资源 ID）

- `unit001.csv`（`cat_id = 1`，「貓咪」）对应的图标、贴图与动画文件名均为 **0-based** `asset_id = cat_id - 1`：
  - 图标：`uni000_f00.png` / `udi000_f.png`
  - 贴图：`000_f.png`
  - 骨骼动画：`000_f.imgcut` / `000_f.mamodel` / `000_f00..03.maanim`
- 老单位 53 列，新单位追加至 97 / 119 列；`tbcml.CatStats` 按 110 列解析。

### `DataLocal/unitbuy.csv`

- 882 行，行号 `i`（0-based）对应 `cat_id = i + 1`、`asset_id = i`；共 63 列，含稀有度与升级费用。

### `DataLocal/t_unit.csv`（前 2 行为占位行）

- 共 794 行：**行 0 与行 1 均为全 0 占位行**；
- 有效敌人共 **792 个**（`row_idx = 2..793`）：
  - `enemy_id = row_idx - 2`（0-based，`0` = 狗仔、`1` = 扭扭蛇、`21` = 看板小妹），与 `resLocal/Enemyname.tsv` 行号、`{enemy_id:03d}_e.*` 动画贴图一致；
  - 关卡 CSV（如 `stage00.csv`）里的敌人编号直接等于 **`t_unit.csv` 的行号 `row_idx`**（如 `2` = 狗仔、`23` = 看板小妹）。

### 本地化

- `resLocal/Unit_Explanation{cat_id}_tw.csv`：文件名不补零（1-based `cat_id`），每行 `名称|说明|...` 对应各形态。
- `resLocal/Enemyname.tsv`：0-based 行号对应 `enemy_id`。
- 部分含文字的敌人/UI 会提供本地化后缀（如 `021_e_tw.imgcut`）。

### 图集

`*.imgcut` 真实格式为无 id 列的 `x,y,w,h,label`，由 `tools/build_data.py` 合并 `Server/ImageDataServer` 与 `ImageDataLocal`（`Local` 优先，但忽略 1×1 占位 PNG）。

## 4. 生成物

`npm run data:build` 输出：

- `public/data/units.json`：`{ id, assetId, name, rarity, rarityLabel, icon, forms[] }`
- `public/data/enemies.json`：`{ id, tUnitRow, name, hp, damage, range, speed, kbs, money, areaAttack, foreswing, attackInterval, traits }`
- `public/data/atlases.json`：195 个 UI 图集
- `public/data/summary.json`：含统计数量、稀有度分布与资源覆盖率审计
- `public/assets/ui/*.png`：`ImageServer` + `ImageLocal` 合并结果
- `public/assets/units/*.png`：`UnitServer` + `UnitLocal` 合并结果

## 5. 后续待补（Phase 1）

- 单位与敌人导出战斗级完整能力参数（概率、持续帧、倍率、多段攻击 `attack_2/3`、远范/全范 `lds/ldr`、`unit_level.csv` 成长曲线）。
- 关卡表（`stage00..47.csv`、`stageNormal*.csv`）解析导出。
- `.caf` 音效批量转码为 Web 可播放格式（`.ogg`/`.mp3`）。
