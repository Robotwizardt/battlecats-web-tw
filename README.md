# NYANKO WEB — 猫咪大战争 TW 15.7.0 网页复刻

本项目是一个**本地、个人自用**的《猫咪大战争》网页客户端工程，基线为台服 **15.7.0**（`jp.co.ponos.battlecatstw`，versionCode `1507000`）。

当前处于 **M0：数据管线 + 开发期数据/图集检查器**。战斗引擎和 1:1 UI 场景尚未开始实现。

## 快速开始

```bash
npm install
npm run data:extract   # 需要 /tmp/bc_tw_15.7.0.xapk，或改 package.json 里的 --apk 路径
npm run data:build
npm run dev
```

打开 `http://localhost:5173`，可看到：

- **数据**：882 只猫、2,618 个形态、793 个敌人、391 个联组，支持猫名/编号搜索。
- **图集**：从 `ImageDataLocal/*.imgcut` 解析出的 100 个 UI 图集，可缩放、查看切片、点击复制 `x,y,w,h`，用于后续 1:1 布局。

## 目录

```
AGENTS.md                 工作区操作规范
data/apk/                  原始 XAPK（gitignored）
data/tw-15.7.0/           解包后的游戏数据（gitignored）
  raw/                    DataLocal / MapLocal / UnitLocal / resLocal / ImageLocal / ImageDataLocal
  native/libnative-lib.so 后续 Ghidra / Unicorn 验证用
public/
  data/                   生成的 units/enemies/atlases/summary JSON（gitignored）
  assets/ui/              ImageLocal UI 图集 PNG（gitignored）
  assets/units/           UnitLocal 单位图标（gitignored）
src/
  game/types.ts           数据 schema
  game/useJson.ts         轻量 fetch hook
  ui/Stage.tsx            1080×1920 逻辑画布 + 等比缩放
  ui/DataView.tsx         猫咪数据库
  ui/AtlasView.tsx        UI 图集切片检查器
tools/
  extract_apk.py          XAPK → tbcml 解密 → raw/
  build_data.py           raw/ → typed JSON + 静态资源
docs/
  data-pipeline.md        数据表、字段映射、版本 diff 流程
  assets-inventory.md     资源/动画清单与覆盖边界
```

## 数据事实（TW 15.7.0）

| 项目 | 数量 |
|---|---:|
| DataLocal 文件 | 8,959 |
| 猫咪 | 882 |
| 形态 | 2,618 |
| 敌人 | 793 |
| 联组 | 391 |
| UI 图集（已索引） | 100 |

## 后续

1. **M1 UI 壳**：主页、编队、升级、关卡选择、战斗 HUD、结算的 1080×1920 静态布局。
2. **M2 场景系统**：`SceneDef` JSON + 布局编辑器 + 截图 diff。
3. **M3 战斗**：按 `battle-cats-pvp/rea_battle_decomp/NATIVE_COMBAT_SPEC.md` 移植 30Hz 确定性战斗循环。
4. **M4 养成**：等级、进化、本能、联组、宝物、扭蛋、任务、存档。

## 版权

游戏素材、数据与角色版权归 PONOS 所有。本仓库只保留自写代码；`data/`、`public/assets/`、`public/data/` 均由本地 APK 生成，不提交、不分发。仅供个人本地学习/研究，不得公开部署或商业化。
