#!/usr/bin/env python3
"""Build typed JSON for the web app from decrypted Battle Cats TW data (Local + Server).

Usage:
  python3 tools/build_data.py --raw data/tw-15.7.0/raw --out public/data --assets public/assets
"""
from __future__ import annotations

import argparse
import csv
import json
import shutil
import struct
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from PIL import Image

from tbcml.core.game_data.cat_base.cats import (
    CatFormType,
    CatStats,
    UnitBuyData,
)
from tbcml.core.game_data.cat_base.enemies import EnemyStats

RARITY_LABELS = {
    "NORMAL": "普通",
    "SPECIAL": "特别",
    "RARE": "稀有",
    "SUPER_RARE": "激稀有",
    "UBER_RARE": "超激稀有",
    "LEGEND_RARE": "传说稀有",
}

FORM_LETTERS = ("f", "c", "s", "u")

TARGETS = [
    ("target_red", "红"),
    ("target_floating", "浮"),
    ("target_black", "黑"),
    ("target_metal", "钢"),
    ("target_angel", "天"),
    ("target_alien", "异星"),
    ("target_zombie", "僵尸"),
    ("target_relic", "古代"),
    ("target_aku", "魔"),
    ("target_traitless", "无属性"),
]

ENEMY_TRAITS = [
    ("red", "红"),
    ("floating", "浮"),
    ("black", "黑"),
    ("metal", "钢"),
    ("traitless", "无属性"),
    ("angel", "天"),
    ("alien", "异星"),
    ("starred_alien", "异星(星)"),
    ("zombie", "僵尸"),
    ("relic", "古代"),
    ("aku", "魔"),
]

ABILITIES = [
    ("area_attack", "范围"),
    ("strong", "善攻"),
    ("massive_damage", "超大伤害"),
    ("insane_damage", "极伤害"),
    ("insanely_tough", "极耐打"),
    ("crit", "暴击"),
    ("wave", "波动"),
    ("mini_wave", "小波动"),
    ("surge", "烈波"),
    ("knockback", "击退"),
    ("freeze", "冻结"),
    ("slow", "缓速"),
    ("weaken", "降攻"),
    ("strengthen", "攻击强化"),
    ("metal", "金属"),
    ("barrier_breaker", "破盾"),
    ("warp", "传送"),
    ("curse", "诅咒"),
    ("dodge", "闪避"),
    ("counter_surge", "烈波无效"),
]


def png_dimensions(path: Path) -> tuple[int, int] | None:
    try:
        with path.open("rb") as f:
            head = f.read(24)
        if len(head) >= 24 and head[:8] == b"\x89PNG\r\n\x1a\n" and head[12:16] == b"IHDR":
            return struct.unpack(">II", head[16:24])
    except Exception:
        pass
    return None


def is_placeholder_png(path: Path) -> bool:
    if path.suffix.lower() != ".png":
        return False
    dims = png_dimensions(path)
    return dims is not None and dims[0] <= 1 and dims[1] <= 1


def merge_asset_dirs(sources: list[Path], dest: Path) -> int:
    """Copy files from sources in order (later overrides earlier), skipping 1x1 PNG placeholders over real images."""
    dest.mkdir(parents=True, exist_ok=True)
    copied = 0
    for src_dir in sources:
        if not src_dir.exists():
            continue
        for item in src_dir.iterdir():
            if not item.is_file():
                continue
            target = dest / item.name
            if target.exists() and is_placeholder_png(item) and not is_placeholder_png(target):
                continue
            if not target.exists() or item.stat().st_size != target.stat().st_size:
                shutil.copy2(item, target)
            copied += 1
    return copied


def cell_int(cell: str) -> Optional[int]:
    s = cell.split("//", 1)[0].strip()
    if not s:
        return None
    try:
        return int(float(s))
    except ValueError:
        return None


def row_ints(row: list[str], size: int) -> list[Optional[int]]:
    vals = [cell_int(c) for c in row[:size]]
    if len(vals) < size:
        vals.extend([None] * (size - len(vals)))
    return vals


def read_csv_rows(path: Path) -> list[list[str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.reader(f))


def read_localized(path: Path) -> list[tuple[str, str]]:
    if not path.exists():
        return []
    rows = read_csv_rows(path)
    out: list[tuple[str, str]] = []
    for row in rows:
        if not row:
            continue
        parts = row[0].split("|")
        name = parts[0].strip() if parts else ""
        desc = parts[1].strip() if len(parts) > 1 else ""
        out.append((name, desc))
    return out


def ability_on(attr: str, value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, bool):
        return value
    if attr == "strengthen":
        return bool(getattr(value, "hp_percent", 0))
    if hasattr(value, "prob"):
        prob = getattr(value, "prob", None)
        return bool(prob and getattr(prob, "percent", 0))
    return False


def find_unit_icon(units_assets_dir: Path, asset_id: int, form_index: int = 0) -> str | None:
    letters = [FORM_LETTERS[form_index]] if form_index < len(FORM_LETTERS) else ["f"]
    if form_index == 0:
        letters = ["f", "c", "s"]
    for letter in letters:
        for candidate in (
            f"uni{asset_id:03d}_{letter}00.png",
            f"udi{asset_id:03d}_{letter}.png",
        ):
            p = units_assets_dir / candidate
            if p.exists() and not is_placeholder_png(p):
                return f"/assets/units/{candidate}"
    return None


def build_units(raw: Path, assets: Path) -> list[dict]:
    unit_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"
    buy_rows = read_csv_rows(unit_dir / "unitbuy.csv")

    units_assets_dir = assets / "units"
    merge_asset_dirs([raw / "Server" / "UnitServer", raw / "UnitLocal"], units_assets_dir)

    units: list[dict] = []
    for cat_id in range(1, len(buy_rows) + 1):
        asset_id = cat_id - 1
        unit_path = unit_dir / f"unit{cat_id:03d}.csv"
        if not unit_path.exists():
            continue
        rows = read_csv_rows(unit_path)
        localized = read_localized(res_dir / f"Unit_Explanation{cat_id}_tw.csv")

        forms: list[dict] = []
        for form_index, row in enumerate(rows):
            try:
                form_type = CatFormType.from_index(form_index)
            except Exception:
                break
            data = row_ints(row, 110)
            try:
                cs = CatStats(cat_id, form_type, data)
            except Exception as exc:
                print(f"warn: cat {cat_id} form {form_index}: {exc}")
                continue

            name = localized[form_index][0] if form_index < len(localized) else ""
            desc = localized[form_index][1] if form_index < len(localized) else ""
            if not name:
                name = f"猫 {cat_id} 第{form_index + 1}形态"

            targets = [label for attr, label in TARGETS if getattr(cs, attr, False)]
            abilities = [label for attr, label in ABILITIES if ability_on(attr, getattr(cs, attr, None))]

            forms.append(
                {
                    "name": name,
                    "description": desc,
                    "icon": find_unit_icon(units_assets_dir, asset_id, form_index),
                    "hp": cs.hp,
                    "damage": cs.attack_1.damage if cs.attack_1 else None,
                    "range": cs.range,
                    "cost": cs.cost,
                    "speed": cs.speed,
                    "kbs": cs.kbs,
                    "cooldownFrames": cs.recharge_time.frames if cs.recharge_time else None,
                    "cooldownSeconds": round(cs.recharge_time.seconds_float, 2)
                    if cs.recharge_time
                    else None,
                    "attackInterval": cs.attack_interval.frames if cs.attack_interval else None,
                    "foreswing": cs.attack_1.foreswing.frames
                    if cs.attack_1 and cs.attack_1.foreswing
                    else None,
                    "targets": targets,
                    "abilities": abilities,
                }
            )

        if not forms:
            continue

        try:
            buy = UnitBuyData(cat_id, row_ints(buy_rows[cat_id - 1], 63))
            rarity = buy.rarity.name
        except Exception:
            rarity = "NORMAL"

        icon = forms[0]["icon"] or find_unit_icon(units_assets_dir, asset_id, 0)

        units.append(
            {
                "id": cat_id,
                "assetId": asset_id,
                "name": localized[0][0] if localized else forms[0]["name"],
                "rarity": rarity.lower(),
                "rarityLabel": RARITY_LABELS.get(rarity, rarity),
                "icon": icon,
                "forms": forms,
            }
        )

    return units


def build_enemies(raw: Path) -> list[dict]:
    data_dir = raw / "DataLocal"
    rows = read_csv_rows(data_dir / "t_unit.csv")
    names: list[str] = []
    name_path = raw / "resLocal" / "Enemyname.tsv"
    if name_path.exists():
        for line in name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            names.append(line.split("|")[0].strip())

    # t_unit.csv rows 0 and 1 are empty placeholder rows.
    # Row 2 corresponds to 0-based enemy_id 0 (狗仔 / 000_e), and stage CSV enemy_id == t_unit row index.
    enemies: list[dict] = []
    for row_idx in range(2, len(rows)):
        enemy_id = row_idx - 2
        try:
            es = EnemyStats(enemy_id, row_ints(rows[row_idx], 104))
        except Exception as exc:
            print(f"warn: enemy {enemy_id}: {exc}")
            continue
        name = names[enemy_id] if enemy_id < len(names) and names[enemy_id] else f"敌人 {enemy_id}"
        traits = [label for attr, label in ENEMY_TRAITS if getattr(es, attr, False)]
        enemies.append(
            {
                "id": enemy_id,
                "tUnitRow": row_idx,
                "name": name,
                "hp": es.hp,
                "damage": es.attack_1.damage if es.attack_1 else None,
                "range": es.range,
                "speed": es.speed,
                "kbs": es.kbs,
                "money": es.money_drop,
                "areaAttack": bool(es.area_attack),
                "foreswing": es.attack_1.foreswing.frames
                if es.attack_1 and es.attack_1.foreswing
                else None,
                "attackInterval": es.attack_interval.frames if es.attack_interval else None,
                "traits": traits,
            }
        )
    return enemies


def parse_imgcut(path: Path) -> tuple[str, list[dict]] | None:
    lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    if len(lines) < 4 or lines[0].strip() != "[imgcut]":
        return None
    image = lines[2].strip()
    try:
        count = int(lines[3].strip())
    except ValueError:
        return None
    cuts: list[dict] = []
    for line in lines[4 : 4 + count]:
        # Real imgcut rows are: x,y,w,h,label (no id column).
        parts = line.split(",", 4)
        if len(parts) < 4:
            continue
        try:
            x, y, w, h = (int(parts[i].strip()) for i in range(4))
        except ValueError:
            continue
        if w < 2 or h < 2:
            continue
        cuts.append(
            {
                "id": len(cuts) + 1,
                "x": x,
                "y": y,
                "w": w,
                "h": h,
                "label": parts[4].strip() if len(parts) > 4 else "",
            }
        )
    return image, cuts


def build_atlases(raw: Path, assets: Path) -> list[dict]:
    ui_assets_dir = assets / "ui"
    merge_asset_dirs([raw / "Server" / "ImageServer", raw / "ImageLocal"], ui_assets_dir)

    data_dirs = [raw / "Server" / "ImageDataServer", raw / "ImageDataLocal"]
    cut_paths: dict[str, Path] = {}
    prefixes = (
        "img",
        "gatya",
        "bg",
        "mainmenu",
        "itemPack",
        "event",
        "login",
        "worldmap",
        "legend",
        "slot",
        "scratch",
        "medal",
        "mapicon",
        "reward",
        "rating",
        "bubble",
        "ui",
    )
    for d in data_dirs:
        if not d.exists():
            continue
        for cut_path in sorted(d.glob("*.imgcut")):
            if cut_path.name.startswith(prefixes):
                cut_paths[cut_path.stem] = cut_path

    atlases: list[dict] = []
    for stem in sorted(cut_paths):
        parsed = parse_imgcut(cut_paths[stem])
        if not parsed:
            continue
        image_name, cuts = parsed
        image_path = ui_assets_dir / image_name
        if not image_path.exists() or is_placeholder_png(image_path) or len(cuts) < 2:
            continue
        try:
            with Image.open(image_path) as im:
                width, height = im.size
        except Exception:
            continue
        atlases.append(
            {
                "name": stem,
                "image": f"/assets/ui/{image_name}",
                "width": width,
                "height": height,
                "cuts": cuts,
            }
        )
    return atlases


def audit_coverage(raw: Path, units: list[dict], assets: Path) -> dict:
    num_dirs = [raw / "Server" / "NumberServer", raw / "NumberLocal"]
    anim_dirs = [raw / "Server" / "ImageDataServer", raw / "ImageDataLocal"]
    ui_dir = assets / "ui"

    def has_file(dirs: list[Path], name: str) -> bool:
        for d in dirs:
            p = d / name
            if p.exists() and not is_placeholder_png(p):
                return True
        return False

    # Basic 10 cats (asset_id 0..9, first form f)
    basic_cats_ready = 0
    for aid in range(10):
        ok = (
            has_file(num_dirs, f"{aid:03d}_f.png")
            and has_file(anim_dirs, f"{aid:03d}_f.imgcut")
            and has_file(anim_dirs, f"{aid:03d}_f.mamodel")
            and has_file(anim_dirs, f"{aid:03d}_f00.maanim")
        )
        if ok:
            basic_cats_ready += 1

    # Chapter 1 stages (stage00.csv .. stage47.csv) unique enemies
    ch1_enemy_ids: set[int] = set()
    for st in range(48):
        p = raw / "DataLocal" / f"stage{st:02d}.csv"
        if not p.exists():
            continue
        rows = read_csv_rows(p)
        for row in rows[1:]:
            if not row:
                continue
            eid_raw = cell_int(row[0])
            if eid_raw and eid_raw >= 2:
                ch1_enemy_ids.add(eid_raw - 2)

    ch1_enemies_ready = 0
    for eid in sorted(ch1_enemy_ids):
        ok = (
            has_file(num_dirs, f"{eid:03d}_e.png")
            and has_file(anim_dirs, f"{eid:03d}_e.imgcut")
            and has_file(anim_dirs, f"{eid:03d}_e.mamodel")
            and has_file(anim_dirs, f"{eid:03d}_e00.maanim")
        )
        if ok:
            ch1_enemies_ready += 1

    bgs_ready = sum(
        1 for i in range(16) if (ui_dir / f"bg{i:03d}.png").exists() and not is_placeholder_png(ui_dir / f"bg{i:03d}.png")
    )
    units_with_icon = sum(1 for u in units if u["icon"])

    return {
        "unitsWithIcon": units_with_icon,
        "totalUnits": len(units),
        "basicCatsReady": basic_cats_ready,
        "basicCatsTotal": 10,
        "ch1EnemiesReady": ch1_enemies_ready,
        "ch1EnemiesTotal": len(ch1_enemy_ids),
        "coreBgsReady": bgs_ready,
        "coreBgsTotal": 16,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--assets", required=True)
    args = ap.parse_args()

    raw = Path(args.raw)
    out = Path(args.out)
    assets = Path(args.assets)
    out.mkdir(parents=True, exist_ok=True)
    assets.mkdir(parents=True, exist_ok=True)

    units = build_units(raw, assets)
    enemies = build_enemies(raw)
    atlases = build_atlases(raw, assets)
    coverage = audit_coverage(raw, units, assets)

    combos_path = raw / "DataLocal" / "NyancomboData.csv"
    combos = len(read_csv_rows(combos_path)) if combos_path.exists() else 0
    data_files = len(list((raw / "DataLocal").glob("*"))) if (raw / "DataLocal").exists() else 0

    summary = {
        "version": "15.7.0",
        "region": "TW",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "counts": {
            "units": len(units),
            "forms": sum(len(u["forms"]) for u in units),
            "enemies": len(enemies),
            "combos": combos,
            "dataFiles": data_files,
            "atlases": len(atlases),
        },
        "coverage": coverage,
        "rarities": {
            key.lower(): {"label": label, "count": sum(1 for u in units if u["rarity"] == key.lower())}
            for key, label in RARITY_LABELS.items()
        },
    }

    def dump(name: str, data: Any) -> None:
        path = out / name
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{name}: {path.stat().st_size / 1024:.1f} KB")

    dump("units.json", units)
    dump("enemies.json", enemies)
    dump("atlases.json", atlases)
    dump("summary.json", summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
