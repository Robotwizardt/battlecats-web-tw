# 资源清单（TW 15.7.0）

## 已解包的 APK 内资源

`data/tw-15.7.0/raw/`：

| 目录 | 文件数 | 内容 |
|---|---:|---|
| DataLocal | 8,959 | 猫、敌人、关卡、扭蛋、道具、联组、宝物等 CSV |
| MapLocal | 1,306 | 地图/关卡资源 |
| UnitLocal | 379 | 单位图标（`uni*` / `udi*`） |
| resLocal | 1,131 | 本地化文本、说明、敌人名 |
| ImageLocal | 950 | UI、背景、图集 PNG（29.9 MB） |
| ImageDataLocal | 9,229 | 动画/切图：6,323 `.imgcut`、760 `.mamodel`、2,146 `.maanim` |
| DownloadLocal | 6 | 下载页占位资源 |
| NumberLocal | 288 | 数字、伤害数字、小图 |
| BaseAssets | 234 | APK `assets/` 根目录：38 个音频（OGG/CAF，39.5 MB）、HTML/CSS/配置/公告图 |

原生库：

- `data/tw-15.7.0/native/libnative-lib.so`（11.55 MB，ARM64）
- 仅解包，尚未反编译。

## 动画覆盖说明

- `ImageDataLocal` 不是“每个 unitXXX 一份动画”：
  - 6,323 个 `imgcut` 包含单位、UI、背景、特效、地图等所有切图描述。
  - 760 个 `mamodel` 是模型；2,146 个 `maanim` 是动画。
  - 按数字前缀统计，只有 **264 个编号组**有独立动画文件（`001_*`、`002_*`…`881_*`，中间大量跳号）。
- 这不等于解包漏了：剩余单位大多复用模型/`000` 通用资源，或属于活动/联动期间才下载的资源。
- 要严格确认“某只猫的动画是否在本地”，需要继续解析 `unitXXX.csv` 的动画/模型引用字段（`spawn_anim`、`soul_anim` 等），做覆盖审计。

## 没有包含在 APK 里的内容

- 活动/联动期间从服务器按需下载的图片、动画、BGM。
- 服务器下发的活动表、扭蛋池、公告、存档、排行榜。
- APK 根目录 `assets/ad-viewer/` 的广告播放器（37 个文件，非游戏内容，未复制）。
- `libnative-lib.so` 的战斗逻辑（已提取二进制，未反编译）。

## 复核命令

```bash
find data/tw-15.7.0/raw/ImageDataLocal -type f | sed 's/.*\.//' | sort | uniq -c
find data/tw-15.7.0/raw/BaseAssets -type f | sed 's/.*\.//' | sort | uniq -c
```

`data/tw-15.7.0/manifest.json` 记录了 XAPK 的 SHA-256、包名、版本和每个 pack 的文件数。
