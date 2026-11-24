# 资源清单（TW 15.7.0）

## 已解包的 APK 本地包（`data/tw-15.7.0/raw/`）

| 目录 | 文件数 | 内容 |
|---|---:|---|
| DataLocal | 8,959 | 猫、敌人、全 6,357 关卡表、扭蛋、道具、联组、宝物、本能、猫咪砲等 CSV |
| MapLocal | 1,306 | 地图/关卡资源 |
| UnitLocal | 379 | 新单位图标（`uni*` / `udi*`） |
| resLocal | 1,131 | 繁中本地化文本、关卡/地图名、敌人图鉴、宝物说明 |
| ImageLocal | 950 | UI、背景、图集 PNG（含部分 1×1 占位图） |
| ImageDataLocal | 9,229 | 动画/切图：6,323 `.imgcut`、760 `.mamodel`、2,146 `.maanim` |
| DownloadLocal | 6 | 下载页占位资源 |
| NumberLocal | 288 | 少量新单位精灵图与数字资源 |
| BaseAssets | 234 | APK `assets/` 根目录：音频、`download_0..35.tsv` 等 |

## 已拉取并解密的 Server 资源包（`data/tw-15.7.0/raw/Server/`）

由 `tools/fetch_server_packs.py` 按 `libnative-lib.so` 的 TW 36 项版本表与 `BaseAssets/download_0..35.tsv` 拉取（共 36 个 ZIP，685.42 MB，全部 MD5 校验通过）：

| 目录 | 文件数 | 内容 |
|---|---:|---|
| Server/ImageDataServer | 15,671 | 全量服务器侧骨骼动画：2,605 `.imgcut`、2,602 `.mamodel`、10,464 `.maanim` |
| Server/ImageServer | 3,558 | 完整战场背景（`bg000.png` 等）、城塔（`ec*` / `rc*`）、UI 图集 |
| Server/MapServer | 5,900 | 地图、关名图、章图资源 |
| Server/NumberServer | 2,762 | 全量猫与敌人精灵贴图（`000_f.png`、`000_e.png` 等） |
| Server/UnitServer | 3,889 | 全量单位图标（`uni000_f00.png`、`udi000_f.png` 等） |
| Server/Audio | 164 | BGM（`.ogg`）与 SFX（`.caf`，已由 `tools/export_audio.py` 批量转码为 Web 可播 `.wav`） |

## 核心覆盖审计（由 `npm run data:build` 生成）

- 总可玩官方关卡：**6,429**（主线 432 + 旧/真/零传奇 827 + 魔界 49 + 12 座官方高塔 260 + 道场 6 + 7 个分片包 4,855）
- 猫咪图标覆盖：**786 / 882**（剩余多为蛋形态/占位槽位）
- 2D 骨骼动画覆盖：基础包预导出 **51** 套核心动画 + Vite 按需中间件动态服务全量 882 猫（含四阶 `_u`）与 792 敌
- 音频资源：**102** 首 `.ogg` BGM + **94** 首 `.wav` 战斗/UI 音效（`public/assets/audio/`）
- 核心战场背景（`bg000`–`bg015`）：**16 / 16**
- UI 图集（合并 `ImageServer` + `ImageLocal` 后）：**195** 个

## 合并规则

- `Server` 资源作为底层基线，`Local` 资源作为覆盖层；
- 若 `Local` 中存在 `1×1` PNG 占位图而 `Server` 中已有真实图片，跳过占位图覆盖。

## 复核命令

```bash
npm run data:fetch-server
npm run data:build
```

`data/tw-15.7.0/manifest.json` 与 `data/tw-15.7.0/server_manifest.json` 分别记录 APK 与 36 个 Server 包的解包清单。
