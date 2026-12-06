#!/usr/bin/env python3
"""Build typed combat-grade JSON, stage data, and skeletal animation bundles from TW 15.7.0 raw data.

Usage:
  python3 tools/build_data.py --raw data/tw-15.7.0/raw --out public/data --assets public/assets
"""
from __future__ import annotations

import argparse
import csv
import json
import re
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
    "NORMAL": "基本",
    "SPECIAL": "EX",
    "RARE": "稀有",
    "SUPER_RARE": "激稀有",
    "UBER_RARE": "超激稀有",
    "LEGEND_RARE": "傳說稀有",
}

FORM_LETTERS = ("f", "c", "s", "u")

ANIM_LABELS = {
    "00": "移动 (walk)",
    "01": "待机 (idle)",
    "02": "攻击 (attack)",
    "03": "击退 (kb)",
    "04": "潜地/进场 (entry)",
    "05": "钻出 (emerge)",
}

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
    ("resistant", "耐打"),
    ("massive_damage", "超大伤害"),
    ("insane_damage", "极伤害"),
    ("insanely_tough", "极耐打"),
    ("crit", "暴击"),
    ("wave", "波动"),
    ("surge", "烈波"),
    ("knockback", "击退"),
    ("freeze", "冻结"),
    ("slow", "缓速"),
    ("weaken", "降攻"),
    ("strengthen", "攻击强化"),
    ("is_metal", "金属"),
    ("barrier_breaker", "破盾"),
    ("warp", "传送"),
    ("curse", "诅咒"),
    ("dodge", "闪避"),
    ("counter_surge", "烈波反击"),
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


def is_placeholder_text(text: str | None) -> bool:
    s = (text or "").strip()
    return not s or s in ("＠", "ダミー") or "ダミー" in s


def is_numeric_dummy_name(text: str | None) -> bool:
    s = (text or "").strip()
    return bool(re.match(r"^\d+[-_]\d+$", s))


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


def read_localized_jp(path: Path) -> list[tuple[str, str]]:
    """Read JP comma-delimited Unit_Explanation*_ja.csv -> [(name, desc)]."""
    if not path.exists():
        return []
    out: list[tuple[str, str]] = []
    for row in read_csv_rows(path):
        if not row:
            continue
        name = row[0].strip()
        # JP Unit_Explanation*_ja.csv stores 3 description lines in cols 1..3 (col 4 is furigana)
        desc_parts = [c.strip() for c in row[1:4] if c.strip() and c.strip() != "＠"]
        out.append((name, " ".join(desc_parts)))
    return out


def load_merged_map_names(raw: Path, jp_raw: Path | None = None) -> dict[int, str]:
    """Load Map_Name.csv with TW (pipe-delimited) primary and JP (comma-delimited) fallback for missing/dummy rows."""
    map_names: dict[int, str] = {}
    if jp_raw is not None:
        jp_mn = jp_raw / "resLocal" / "Map_Name.csv"
        if jp_mn.exists():
            for row in read_csv_rows(jp_mn):
                if len(row) >= 2:
                    mid = cell_int(row[0])
                    nm = row[1].strip()
                    if mid is not None and not is_placeholder_text(nm):
                        map_names[mid] = nm
    tw_mn = raw / "resLocal" / "Map_Name.csv"
    if tw_mn.exists():
        for line in tw_mn.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            parts = line.split("|")
            if len(parts) >= 2:
                mid = cell_int(parts[0])
                nm = parts[1].strip()
                if mid is not None and not is_placeholder_text(nm):
                    map_names[mid] = nm
    return map_names


def load_merged_stage_names(raw: Path, jp_raw: Path | None, tw_filename: str) -> list[list[str]]:
    """Load StageName_*_tw.csv (pipe-delimited) with cell-level fallback from JP StageName_*_ja.csv (comma-delimited)."""
    tw_rows: list[list[str]] = []
    tw_path = raw / "resLocal" / tw_filename
    if tw_path.exists():
        for line in tw_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            cells = [x.strip() for x in line.split("|")]
            while cells and (not cells[-1] or cells[-1] == "＠"):
                cells.pop()
            tw_rows.append(["" if x == "＠" else x for x in cells])

    jp_rows: list[list[str]] = []
    if jp_raw is not None:
        ja_filename = tw_filename.replace("_tw.csv", "_ja.csv")
        jp_path = jp_raw / "resLocal" / ja_filename
        if jp_path.exists():
            for row in read_csv_rows(jp_path):
                cells = [x.strip() for x in row]
                while cells and (not cells[-1] or cells[-1] == "＠"):
                    cells.pop()
                jp_rows.append(["" if x == "＠" else x for x in cells])

    max_rows = max(len(tw_rows), len(jp_rows))
    merged: list[list[str]] = []
    for r_idx in range(max_rows):
        t_row = tw_rows[r_idx] if r_idx < len(tw_rows) else []
        j_row = jp_rows[r_idx] if r_idx < len(jp_rows) else []
        max_cols = max(len(t_row), len(j_row))
        out_row: list[str] = []
        for c_idx in range(max_cols):
            t_val = t_row[c_idx] if c_idx < len(t_row) else ""
            j_val = j_row[c_idx] if c_idx < len(j_row) else ""
            if not is_placeholder_text(t_val):
                out_row.append(t_val)
            elif not is_placeholder_text(j_val):
                out_row.append(j_val)
            else:
                out_row.append("")
        merged.append(out_row)
    return merged


def prob_percent(obj: Any) -> int:
    if obj is None:
        return 0
    prob = getattr(obj, "prob", None)
    val = getattr(prob, "percent", 0) if prob is not None else 0
    return int(val or 0)


def frames_val(obj: Any) -> int:
    if obj is None:
        return 0
    return int(getattr(obj, "frames", 0) or 0)


def ability_on(attr: str, value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, bool):
        return value
    if attr == "strengthen":
        return bool(getattr(value, "hp_percent", 0))
    if hasattr(value, "prob"):
        return prob_percent(value) > 0
    return False


def extract_attacks(stats: Any, raw_data: list[Optional[int]] | None = None, is_enemy: bool = False) -> list[dict]:
    out: list[dict] = []
    for idx, attr in enumerate(("attack_1", "attack_2", "attack_3")):
        atk = getattr(stats, attr, None)
        if atk is None:
            continue
        dmg = int(getattr(atk, "damage", 0) or 0)
        if idx > 0 and dmg <= 0:
            continue
        lds_flag = bool(getattr(atk, "long_distance_flag", False))
        lds = int(getattr(atk, "long_distance_start", 0) or 0)
        ldr = int(getattr(atk, "long_distance_range", 0) or 0)
        # Supplement multi-hit LD for 2nd & 3rd hits directly from raw TW 15.7.0 CSV columns
        if raw_data is not None and idx > 0:
            base_col = (95 if is_enemy else 99) + (idx - 1) * 3
            if len(raw_data) > base_col + 2 and (raw_data[base_col] or 0) > 0:
                r_lds = int(raw_data[base_col + 1] or 0)
                r_ldr = int(raw_data[base_col + 2] or 0)
                if r_ldr != 0:
                    lds_flag = True
                    lds = r_lds
                    ldr = r_ldr
        if ldr == 0:
            lds_flag = False
        raw_use_ab = getattr(atk, "use_ability", None)
        use_ab = True if (idx == 0 and raw_use_ab is None) else bool(raw_use_ab)
        out.append(
            {
                "damage": dmg,
                "foreswing": frames_val(getattr(atk, "foreswing", None)),
                "useAbility": use_ab,
                "longDistance": lds_flag,
                "lds": lds,
                "ldr": ldr,
            }
        )
    if len(out) == 1:
        out[0]["useAbility"] = True
    return out


def extract_cat_combat_abilities(cs: CatStats, raw_data: list[Optional[int]] | None = None) -> dict[str, Any]:
    ab: dict[str, Any] = {}
    for key, attr in (
        ("strong", "strong"),
        ("resistant", "resistant"),
        ("massiveDamage", "massive_damage"),
        ("insaneDamage", "insane_damage"),
        ("insanelyTough", "insanely_tough"),
        ("attacksOnly", "attacks_only"),
        ("extraMoney", "extra_money"),
        ("baseDestroyer", "base_destroyer"),
        ("metal", "is_metal"),
        ("zombieKiller", "zombie_killer"),
        ("waveBlocker", "wave_blocker"),
        ("waveImmunity", "wave_immunity"),
        ("knockbackImmunity", "knockback_immunity"),
        ("freezeImmunity", "freeze_immunity"),
        ("slowImmunity", "slow_immunity"),
        ("weakenImmunity", "weaken_immunity"),
        ("curseImmunity", "curse_immunity"),
        ("surgeImmunity", "surge_immunity"),
        ("warpBlocker", "warp_blocker"),
        ("counterSurge", "counter_surge"),
        ("toxicImmunity", "toxic_immunity"),
        ("colossusSlayer", "collossus_slayer"),
        ("behemothSlayer", "behemoth_slayer"),
    ):
        if getattr(cs, attr, False):
            ab[key] = True

    if prob_percent(cs.knockback) > 0:
        ab["knockback"] = {"prob": prob_percent(cs.knockback)}
    if prob_percent(cs.freeze) > 0:
        ab["freeze"] = {"prob": prob_percent(cs.freeze), "duration": frames_val(cs.freeze.time)}
    if prob_percent(cs.slow) > 0:
        ab["slow"] = {"prob": prob_percent(cs.slow), "duration": frames_val(cs.slow.time)}
    if prob_percent(cs.weaken) > 0:
        ab["weaken"] = {
            "prob": prob_percent(cs.weaken),
            "duration": frames_val(cs.weaken.time),
            "multiplier": int(getattr(cs.weaken, "multiplier", 50) or 50),
        }
    if prob_percent(cs.crit) > 0:
        ab["crit"] = {"prob": prob_percent(cs.crit)}
    if prob_percent(cs.wave) > 0:
        ab["wave"] = {
            "prob": prob_percent(cs.wave),
            "level": int(getattr(cs.wave, "level", 1) or 1),
            "isMini": bool(getattr(cs.wave, "is_mini", False)),
        }
    if prob_percent(cs.surge) > 0:
        ab["surge"] = {
            "prob": prob_percent(cs.surge),
            "level": int(getattr(cs.surge, "level", 1) or 1),
            "start": round(int(getattr(cs.surge, "start", 0) or 0) / 4),
            "range": round(int(getattr(cs.surge, "range", 0) or 0) / 4),
        }
    if cs.strengthen and int(getattr(cs.strengthen, "hp_percent", 0) or 0) > 0:
        ab["strengthen"] = {
            "hpPercent": int(cs.strengthen.hp_percent or 0),
            "multiplier": int(
                getattr(cs.strengthen, "multiplier_percent", None)
                or getattr(cs.strengthen, "multiplier", 0)
                or 0
            ),
        }
    if prob_percent(cs.lethal_strike) > 0:
        ab["survive"] = {"prob": prob_percent(cs.lethal_strike)}
    if prob_percent(cs.barrier_breaker) > 0:
        ab["barrierBreaker"] = {"prob": prob_percent(cs.barrier_breaker)}
    if prob_percent(cs.shield_pierce) > 0:
        ab["shieldPierce"] = {"prob": prob_percent(cs.shield_pierce)}
    if prob_percent(cs.savage_blow) > 0:
        ab["savageBlow"] = {
            "prob": prob_percent(cs.savage_blow),
            "multiplier": int(getattr(cs.savage_blow, "multiplier", 200) or 200),
        }
    if prob_percent(cs.dodge) > 0:
        ab["dodge"] = {"prob": prob_percent(cs.dodge), "duration": frames_val(cs.dodge.time)}
    if prob_percent(cs.curse) > 0:
        ab["curse"] = {"prob": prob_percent(cs.curse), "duration": frames_val(cs.curse.time)}
    bd = getattr(cs, "behemoth_dodge", None)
    if bd is not None and prob_percent(bd) > 0:
        ab["behemothDodge"] = {"prob": prob_percent(bd), "duration": frames_val(getattr(bd, "time", None)) or 30}

    # TW 15.7.0 extended cat CSV columns (cols 53, 77, 94, 98, 108..116)
    if raw_data is not None:
        def gi(col: int) -> int:
            return int(raw_data[col] or 0) if col < len(raw_data) and raw_data[col] is not None else 0

        if gi(53) > 0:
            ab["witchKiller"] = True
        if gi(77) > 0:
            ab["evaKiller"] = True
        if gi(94) > 0 and "wave" in ab:
            ab["wave"]["isMini"] = True
        if gi(98) > 0:
            ab["soulstrike"] = True
        if gi(108) > 0 and "surge" in ab:
            ab["surge"]["isMini"] = True
        if gi(109) > 0:
            ab["counterSurge"] = True
        if gi(110) > 0:
            ab["conjure"] = gi(110)
        if gi(111) > 0:
            ab["sageSlayer"] = True
        if gi(112) > 0:
            ab["metalKiller"] = gi(112)
        if gi(113) > 0:
            ab["explosion"] = {
                "prob": gi(113),
                "offset": round(gi(114) / 4),
                "range": round(gi(115) / 4),
            }
        if gi(116) > 0:
            ab["explosionImmunity"] = True
        if gi(117) > 0:
            ab["villainSlayer"] = True

    return ab


def extract_enemy_combat_abilities(es: EnemyStats, raw_data: list[Optional[int]] | None = None) -> dict[str, Any]:
    ab: dict[str, Any] = {}
    for key, attr in (
        ("baseDestroyer", "base_destroyer"),
        ("waveBlocker", "wave_blocker"),
        ("waveImmunity", "wave_immunity"),
        ("knockbackImmunity", "knockback_immunity"),
        ("freezeImmunity", "freeze_immunity"),
        ("slowImmunity", "slow_immunity"),
        ("weakenImmunity", "weaken_immunity"),
        ("surgeImmunity", "surge_immunity"),
        ("warpBlocker", "warp_blocker"),
        ("counterSurge", "counter_surge"),
    ):
        if getattr(es, attr, False):
            ab[key] = True

    if prob_percent(es.knockback) > 0:
        ab["knockback"] = {"prob": prob_percent(es.knockback)}
    if prob_percent(es.freeze) > 0:
        ab["freeze"] = {"prob": prob_percent(es.freeze), "duration": frames_val(es.freeze.time)}
    if prob_percent(es.slow) > 0:
        ab["slow"] = {"prob": prob_percent(es.slow), "duration": frames_val(es.slow.time)}
    if prob_percent(es.weaken) > 0:
        ab["weaken"] = {
            "prob": prob_percent(es.weaken),
            "duration": frames_val(es.weaken.time),
            "multiplier": int(getattr(es.weaken, "multiplier", 50) or 50),
        }
    if prob_percent(es.crit) > 0:
        ab["crit"] = {"prob": prob_percent(es.crit)}
    if prob_percent(es.wave) > 0:
        ab["wave"] = {
            "prob": prob_percent(es.wave),
            "level": int(getattr(es.wave, "level", 1) or 1),
            "isMini": bool(getattr(es.wave, "is_mini", False)),
        }
    if prob_percent(es.surge) > 0:
        ab["surge"] = {
            "prob": prob_percent(es.surge),
            "level": int(getattr(es.surge, "level", 1) or 1),
            "start": round(int(getattr(es.surge, "start", 0) or 0) / 4),
            "range": round(int(getattr(es.surge, "range", 0) or 0) / 4),
        }
    if es.strengthen and int(getattr(es.strengthen, "hp_percent", 0) or 0) > 0:
        ab["strengthen"] = {
            "hpPercent": int(es.strengthen.hp_percent or 0),
            "multiplier": int(
                getattr(es.strengthen, "multiplier_percent", None)
                or getattr(es.strengthen, "multiplier", 0)
                or 0
            ),
        }
    if prob_percent(es.survive_lethal_strike) > 0:
        ab["survive"] = {"prob": prob_percent(es.survive_lethal_strike)}
    if es.burrow and int(getattr(es.burrow, "count", 0) or 0) != 0:
        ab["burrow"] = {
            "count": int(es.burrow.count or 0),
            "distance": round(int(getattr(es.burrow, "distance", 0) or 0) / 4),
        }
    if es.revive and int(getattr(es.revive, "count", 0) or 0) != 0:
        ab["revive"] = {
            "count": int(es.revive.count or 0),
            "time": frames_val(es.revive.time),
            "hpPercent": int(getattr(es.revive, "hp_remain_percent", 0) or 0),
        }
    if es.barrier and int(getattr(es.barrier, "hp", 0) or 0) > 0:
        ab["barrier"] = {"hp": int(es.barrier.hp or 0)}
    if es.shield and int(getattr(es.shield, "hp", 0) or 0) > 0:
        ab["shield"] = {
            "hp": int(es.shield.hp or 0),
            "regenPercent": int(getattr(es.shield, "percent_heal_kb", 0) or 0),
        }
    if prob_percent(es.warp) > 0:
        ab["warp"] = {
            "prob": prob_percent(es.warp),
            "duration": frames_val(es.warp.time),
            "minDist": round(int(getattr(es.warp, "min_distance", 0) or 0) / 4),
            "maxDist": round(int(getattr(es.warp, "max_distance", 0) or 0) / 4),
        }
    if prob_percent(getattr(es, "curse", None)) > 0:
        ab["curse"] = {
            "prob": prob_percent(es.curse),
            "duration": frames_val(es.curse.time),
        }
    if prob_percent(getattr(es, "savage_blow", None)) > 0:
        ab["savageBlow"] = {
            "prob": prob_percent(es.savage_blow),
            "multiplier": int(getattr(es.savage_blow, "multiplier", 200) or 200),
        }
    if prob_percent(getattr(es, "dodge", None)) > 0:
        ab["dodge"] = {
            "prob": prob_percent(es.dodge),
            "duration": frames_val(es.dodge.time),
        }
    tx = getattr(es, "toxic", None)
    if tx is not None and prob_percent(tx) > 0:
        ab["toxic"] = {"prob": prob_percent(tx), "hpPercent": int(getattr(tx, "hp_percent", 0) or 0)}

    # TW 15.7.0 extended enemy CSV columns (cols 86, 89..92, 102..108)
    if raw_data is not None:
        def gi(col: int) -> int:
            return int(raw_data[col] or 0) if col < len(raw_data) and raw_data[col] is not None else 0

        if gi(86) > 0 and "wave" in ab:
            ab["wave"]["isMini"] = True
        if gi(89) > 0:
            ab["deathSurge"] = {
                "prob": gi(89),
                "start": round(gi(90) / 4),
                "range": round(gi(91) / 4),
                "level": max(1, gi(92) or 1),
            }
        if gi(102) > 0 and "surge" in ab:
            ab["surge"]["isMini"] = True
        if gi(103) > 0:
            ab["counterSurge"] = True
        if gi(105) > 0:
            ab["explosionImmunity"] = True
        if gi(106) > 0:
            ab["explosion"] = {
                "prob": gi(106),
                "offset": round(gi(107) / 4),
                "range": round(gi(108) / 4),
            }

    return ab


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


def form_has_udi(units_assets_dir: Path, asset_id: int, form_index: int) -> bool:
    """True only when the form's udi PNG exists and is a real (>1x1) image."""
    if form_index >= len(FORM_LETTERS):
        return False
    dims = png_dimensions(units_assets_dir / f"udi{asset_id:03d}_{FORM_LETTERS[form_index]}.png")
    return dims is not None and dims[0] > 1 and dims[1] > 1


def build_units(raw: Path, assets: Path, jp_raw: Path | None = None) -> list[dict]:
    unit_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"
    tw_buy_rows = read_csv_rows(unit_dir / "unitbuy.csv")
    tw_level_rows = read_csv_rows(unit_dir / "unitlevel.csv") if (unit_dir / "unitlevel.csv").exists() else []

    jp_unit_dir = (jp_raw / "DataLocal") if jp_raw is not None else None
    jp_res_dir = (jp_raw / "resLocal") if jp_raw is not None else None
    jp_buy_rows = (
        read_csv_rows(jp_unit_dir / "unitbuy.csv")
        if jp_unit_dir is not None and (jp_unit_dir / "unitbuy.csv").exists()
        else []
    )
    jp_level_rows = (
        read_csv_rows(jp_unit_dir / "unitlevel.csv")
        if jp_unit_dir is not None and (jp_unit_dir / "unitlevel.csv").exists()
        else []
    )

    units_assets_dir = assets / "units"
    unit_icon_sources: list[Path] = []
    if jp_raw is not None:
        unit_icon_sources.extend([jp_raw / "Server" / "UnitServer", jp_raw / "UnitLocal"])
    unit_icon_sources.extend([raw / "Server" / "UnitServer", raw / "UnitLocal"])
    merge_asset_dirs(unit_icon_sources, units_assets_dir)

    # UnitLocal ships 1x1 placeholder udi*.png files; never publish them as usable art.
    for stale_udi in units_assets_dir.glob("udi*.png"):
        if is_placeholder_png(stale_udi):
            stale_udi.unlink()

    total_cats = max(len(tw_buy_rows), len(jp_buy_rows))
    units: list[dict] = []
    for cat_id in range(1, total_cats + 1):
        asset_id = cat_id - 1
        tw_unit_path = unit_dir / f"unit{cat_id:03d}.csv"
        jp_unit_path = (jp_unit_dir / f"unit{cat_id:03d}.csv") if jp_unit_dir is not None else None

        tw_rows = read_csv_rows(tw_unit_path) if tw_unit_path.exists() else []
        jp_rows = read_csv_rows(jp_unit_path) if (jp_unit_path is not None and jp_unit_path.exists()) else []
        if not tw_rows and not jp_rows:
            continue

        # Keep TW rows primary; append extra forms from JP (e.g. u=159 Kalisa 4th Ultra Form) or use JP for brand-new units
        if not tw_rows:
            rows = jp_rows
        elif len(jp_rows) > len(tw_rows):
            rows = tw_rows + jp_rows[len(tw_rows) :]
        else:
            rows = tw_rows

        localized_tw = read_localized(res_dir / f"Unit_Explanation{cat_id}_tw.csv")
        localized_jp = (
            read_localized_jp(jp_res_dir / f"Unit_Explanation{cat_id}_ja.csv")
            if jp_res_dir is not None
            else []
        )

        has_tw_buy = asset_id < len(tw_buy_rows)
        has_jp_buy = asset_id < len(jp_buy_rows)
        tw_form0_real = bool(localized_tw and not is_placeholder_text(localized_tw[0][0]))
        jp_form0_real = bool(
            localized_jp
            and not is_placeholder_text(localized_jp[0][0])
            and not is_numeric_dummy_name(localized_jp[0][0])
        )

        # For JP-only units (absent from TW or placeholder-named in TW), TW UnitLocal may ship
        # non-1x1 dummy icons (e.g. #281 gray box uni281_f00/c00 & Basic Cat udi281_f/c) that bypass
        # is_placeholder_png(). Restore JP's authoritative non-placeholder icons before reading forms.
        if jp_raw is not None and (not has_tw_buy or (not tw_form0_real and jp_form0_real)):
            jp_icon_dirs = [jp_raw / "UnitLocal", jp_raw / "Server" / "UnitServer"]
            for fl in FORM_LETTERS[: len(rows)]:
                for fname in (f"uni{asset_id:03d}_{fl}00.png", f"udi{asset_id:03d}_{fl}.png"):
                    jp_icon_src = resolve_first(jp_icon_dirs, [fname])
                    if jp_icon_src is not None:
                        dest_icon = units_assets_dir / fname
                        if (
                            not dest_icon.exists()
                            or dest_icon.stat().st_size != jp_icon_src.stat().st_size
                            or dest_icon.read_bytes() != jp_icon_src.read_bytes()
                        ):
                            shutil.copy2(jp_icon_src, dest_icon)

        forms: list[dict] = []
        for form_index, row in enumerate(rows):
            try:
                form_type = CatFormType.from_index(form_index)
            except Exception:
                break
            data = row_ints(row, 120)
            try:
                cs = CatStats(cat_id, form_type, data[:110])
            except Exception as exc:
                print(f"warn: cat {cat_id} form {form_index}: {exc}")
                continue

            tw_name = localized_tw[form_index][0] if form_index < len(localized_tw) else ""
            tw_desc = localized_tw[form_index][1] if form_index < len(localized_tw) else ""
            jp_name = localized_jp[form_index][0] if form_index < len(localized_jp) else ""
            jp_desc = localized_jp[form_index][1] if form_index < len(localized_jp) else ""
            form_icon = find_unit_icon(units_assets_dir, asset_id, form_index)

            # Detect TW placeholder duplicate on True Form (e.g. u=472 魔肖猊玀->デカネロン, u=183 貓咪賽車G->にゃんこカートP)
            tw_prev_name = localized_tw[form_index - 1][0] if form_index >= 1 and (form_index - 1) < len(localized_tw) else ""
            jp_prev_name = localized_jp[form_index - 1][0] if form_index >= 1 and (form_index - 1) < len(localized_jp) else ""
            tw_is_dup_tf = (
                form_index == 2
                and form_icon is not None
                and not is_placeholder_text(tw_name)
                and tw_name == tw_prev_name
                and not is_placeholder_text(jp_name)
                and not is_numeric_dummy_name(jp_name)
                and jp_name != jp_prev_name
            )
            jp_usable = not is_placeholder_text(jp_name) and (
                not is_numeric_dummy_name(jp_name) or not has_tw_buy
            )

            if not is_placeholder_text(tw_name) and not tw_is_dup_tf:
                name = tw_name
                desc = tw_desc if not is_placeholder_text(tw_desc) else (jp_desc if not is_placeholder_text(jp_desc) else "")
            elif jp_usable:
                name = jp_name
                desc = jp_desc if not is_placeholder_text(jp_desc) else ""
            else:
                name = f"貓 {cat_id} 第{form_index + 1}形態"
                desc = ""

            targets = [label for attr, label in TARGETS if getattr(cs, attr, False)]
            abilities = [label for attr, label in ABILITIES if ability_on(attr, getattr(cs, attr, None))]
            attacks = extract_attacks(cs, data, is_enemy=False)
            combat_abilities = extract_cat_combat_abilities(cs, data)
            if combat_abilities.get("soulstrike") and "灵魂攻击" not in abilities:
                abilities.append("灵魂攻击")
            if combat_abilities.get("conjure") and "召唤" not in abilities:
                abilities.append("召唤")
            if combat_abilities.get("sageSlayer") and "超贤者特效" not in abilities:
                abilities.append("超贤者特效")
            if combat_abilities.get("metalKiller") and "钢铁杀手" not in abilities:
                abilities.append("钢铁杀手")
            if combat_abilities.get("explosion") and "爆波" not in abilities:
                abilities.append("爆波")
            if combat_abilities.get("explosionImmunity") and "爆波无效" not in abilities:
                abilities.append("爆波无效")
            if combat_abilities.get("counterSurge") and "烈波反击" not in abilities:
                abilities.append("烈波反击")

            forms.append(
                {
                    "name": name,
                    "description": desc,
                    "icon": form_icon,
                    "hasUdi": form_has_udi(units_assets_dir, asset_id, form_index),
                    "hp": cs.hp,
                    "damage": cs.attack_1.damage if cs.attack_1 else None,
                    "range": cs.range,
                    "cost": cs.cost,
                    "speed": cs.speed,
                    "kbs": cs.kbs,
                    "width": cs.collision_width,
                    "collisionStart": cs.collision_start,
                    "areaAttack": bool(cs.area_attack),
                    "cooldownFrames": cs.recharge_time.frames if cs.recharge_time else None,
                    "cooldownSeconds": round(cs.recharge_time.seconds_float, 2)
                    if cs.recharge_time
                    else None,
                    "attackInterval": cs.attack_interval.frames if cs.attack_interval else None,
                    "foreswing": cs.attack_1.foreswing.frames
                    if cs.attack_1 and cs.attack_1.foreswing
                    else None,
                    "attacks": attacks,
                    "targets": targets,
                    "abilities": abilities,
                    "combatAbilities": combat_abilities,
                }
            )

        # Trim unreleased PONOS placeholder 3rd/4th rows (duplicate of form 2 with no icon and no _s/_u anim)
        while len(forms) > 2 and forms[-1]["icon"] is None:
            forms.pop()

        if not forms:
            continue

        if has_tw_buy:
            buy_ints = row_ints(tw_buy_rows[asset_id], 63)
            if has_jp_buy:
                jp_buy_ints = row_ints(jp_buy_rows[asset_id], 63)
                # Overlay newly released JP True Form recipe (cols 23, 25, 27..37) when TW has none
                if (buy_ints[25] or -1) <= 0 and (jp_buy_ints[25] or -1) > 0:
                    buy_ints[23] = jp_buy_ints[23]
                    buy_ints[25] = jp_buy_ints[25]
                    buy_ints[27:38] = jp_buy_ints[27:38]
                # Overlay newly released JP Ultra Form recipe (cols 24, 26, 38..48) when TW has none (e.g. u=159 Kalisa)
                if (buy_ints[26] or -1) <= 0 and (jp_buy_ints[26] or -1) > 0:
                    buy_ints[24] = jp_buy_ints[24]
                    buy_ints[26] = jp_buy_ints[26]
                    buy_ints[38:49] = jp_buy_ints[38:49]
        else:
            buy_ints = row_ints(jp_buy_rows[asset_id], 63)

        try:
            buy = UnitBuyData(cat_id, buy_ints)
            rarity = buy.rarity.name
        except Exception:
            rarity = "NORMAL"

        upgrade_costs = [int(v) for v in buy_ints[2:12] if v is not None]
        if asset_id < len(tw_level_rows):
            src_lv_row = tw_level_rows[asset_id]
        elif asset_id < len(jp_level_rows):
            src_lv_row = jp_level_rows[asset_id]
        else:
            src_lv_row = []
        level_curve = [int(c) for c in (cell_int(x) for x in src_lv_row) if c is not None]

        icon = forms[0]["icon"] or find_unit_icon(units_assets_dir, asset_id, 0)

        # Parse Catfruit True Form evolution recipe from unitbuy.csv cols 25..38
        # col 25 = reqLevel (e.g. 30), col 27 = evolveXP, cols 28..37 = 5 pairs of (itemId, count)
        req_lv = buy_ints[25] if len(buy_ints) > 25 and buy_ints[25] is not None else -1
        evo_xp = buy_ints[27] if len(buy_ints) > 27 and buy_ints[27] is not None else 0
        evo_mats: list[dict] = []
        if req_lv > 0:
            for pair in range(5):
                iid = buy_ints[28 + pair * 2] if len(buy_ints) > 29 + pair * 2 else None
                cnt = buy_ints[29 + pair * 2] if len(buy_ints) > 29 + pair * 2 else None
                if iid and iid > 0 and cnt and cnt > 0:
                    evo_mats.append({"itemId": int(iid), "count": int(cnt)})
        true_form_evolve = (
            {"reqLevel": int(req_lv), "xp": int(evo_xp), "materials": evo_mats}
            if req_lv > 0 and evo_mats
            else None
        )

        # Parse Ultra Form (4th Form) evolution recipe from unitbuy.csv cols 26, 38..48
        uf_req_lv = buy_ints[26] if len(buy_ints) > 26 and buy_ints[26] is not None else -1
        uf_xp = buy_ints[38] if len(buy_ints) > 38 and buy_ints[38] is not None else 0
        uf_mats: list[dict] = []
        if len(forms) >= 4 and uf_req_lv > 0:
            for pair in range(5):
                iid = buy_ints[39 + pair * 2] if len(buy_ints) > 40 + pair * 2 else None
                cnt = buy_ints[40 + pair * 2] if len(buy_ints) > 40 + pair * 2 else None
                if iid and iid > 0 and cnt and cnt > 0:
                    uf_mats.append({"itemId": int(iid), "count": int(cnt)})
        ultra_form_evolve = (
            {"reqLevel": int(uf_req_lv), "xp": int(uf_xp), "materials": uf_mats}
            if len(forms) >= 4 and uf_req_lv > 0 and (uf_mats or uf_xp > 0)
            else None
        )

        unlock_stage = int(buy_ints[0]) if len(buy_ints) > 0 and buy_ints[0] is not None else 0
        buy_price = int(buy_ints[1]) if len(buy_ints) > 1 and buy_ints[1] is not None else 0
        unlock_type = int(buy_ints[12]) if len(buy_ints) > 12 and buy_ints[12] is not None else 0
        is_jp_only = bool(
            jp_raw is not None
            and icon is not None
            and not is_numeric_dummy_name(forms[0]["name"])
            and (not has_tw_buy or (not tw_form0_real and jp_form0_real))
        )

        unit_obj: dict[str, Any] = {
            "id": cat_id,
            "assetId": asset_id,
            "name": forms[0]["name"],
            "rarity": rarity.lower(),
            "rarityLabel": RARITY_LABELS.get(rarity, rarity),
            "icon": icon,
            "unlockStage": unlock_stage,
            "buyPrice": buy_price,
            "unlockType": unlock_type,
            "upgradeCosts": upgrade_costs,
            "levelCurve": level_curve,
            "trueFormEvolve": true_form_evolve,
            "ultraFormEvolve": ultra_form_evolve,
            "forms": forms,
        }
        if is_jp_only:
            unit_obj["jpOnly"] = True
        units.append(unit_obj)

    return units


def build_enemies(raw: Path, jp_raw: Path | None = None) -> list[dict]:
    data_dir = raw / "DataLocal"
    rows = read_csv_rows(data_dir / "t_unit.csv")
    if jp_raw is not None and (jp_raw / "DataLocal" / "t_unit.csv").exists():
        jp_rows = read_csv_rows(jp_raw / "DataLocal" / "t_unit.csv")
        if len(jp_rows) > len(rows):
            rows = rows + jp_rows[len(rows) :]

    names: list[str] = []
    name_path = raw / "resLocal" / "Enemyname.tsv"
    if name_path.exists():
        for line in name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            names.append(line.split("|")[0].strip())

    jp_names: list[str] = []
    if jp_raw is not None and (jp_raw / "resLocal" / "Enemyname.tsv").exists():
        for line in (jp_raw / "resLocal" / "Enemyname.tsv").read_text(encoding="utf-8-sig", errors="replace").splitlines():
            jp_names.append(line.split("\t")[0].split("|")[0].strip())

    # t_unit.csv rows 0 and 1 are empty placeholder rows.
    # Row 2 corresponds to 0-based enemy_id 0 (狗仔 / 000_e), and stage CSV enemy_id == t_unit row index.
    enemies: list[dict] = []
    enemy_descs: list[str] = []
    epb_path = raw / "resLocal" / "EnemyPictureBook_tw.csv"
    if epb_path.exists():
        for line in epb_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            parts = [x.strip() for x in line.split("|")]
            body = "".join(x for x in parts[1:] if x and x != "＠")
            enemy_descs.append(body)

    jp_enemy_descs: list[str] = []
    if jp_raw is not None and (jp_raw / "resLocal" / "EnemyPictureBook_ja.csv").exists():
        for row in read_csv_rows(jp_raw / "resLocal" / "EnemyPictureBook_ja.csv"):
            body = "".join(x.strip() for x in row[1:] if x.strip() and x.strip() != "＠")
            jp_enemy_descs.append(body)

    for row_idx in range(2, len(rows)):
        enemy_id = row_idx - 2
        raw_row = row_ints(rows[row_idx], 115)
        try:
            es = EnemyStats(enemy_id, raw_row[:104])
        except Exception as exc:
            print(f"warn: enemy {enemy_id}: {exc}")
            continue
        tw_nm = names[enemy_id] if enemy_id < len(names) else ""
        jp_nm = jp_names[enemy_id] if enemy_id < len(jp_names) else ""
        if not is_placeholder_text(tw_nm):
            name = tw_nm
        elif not is_placeholder_text(jp_nm):
            name = jp_nm
        else:
            name = f"敌人 {enemy_id}"

        tw_desc = enemy_descs[enemy_id] if 0 <= enemy_id < len(enemy_descs) else ""
        jp_desc = jp_enemy_descs[enemy_id] if 0 <= enemy_id < len(jp_enemy_descs) else ""
        desc = tw_desc if not is_placeholder_text(tw_desc) else (jp_desc if not is_placeholder_text(jp_desc) else "")

        traits = [label for attr, label in ENEMY_TRAITS if getattr(es, attr, False)]
        if getattr(es, "baron", False) and "超生命体" not in traits:
            traits.append("超生命体")
        if getattr(es, "behemoth", False) and "超兽" not in traits:
            traits.append("超兽")
        if (raw_row[49] or 0) > 0 and "魔女" not in traits:
            traits.append("魔女")
        if (raw_row[71] or 0) > 0 and "使徒" not in traits:
            traits.append("使徒")
        if (raw_row[104] or 0) > 0 and "超贤者" not in traits:
            traits.append("超贤者")
        if (raw_row[110] or 0) > 0 and "怪人" not in traits:
            traits.append("怪人")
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
                "width": es.collision_width,
                "collisionStart": es.collision_start,
                "money": es.money_drop,
                "areaAttack": bool(es.area_attack),
                "foreswing": es.attack_1.foreswing.frames
                if es.attack_1 and es.attack_1.foreswing
                else None,
                "attackInterval": es.attack_interval.frames if es.attack_interval else None,
                "attacks": extract_attacks(es, raw_row, is_enemy=True),
                "description": desc,
                "traits": traits,
                "combatAbilities": extract_enemy_combat_abilities(es, raw_row),
            }
        )
    return enemies






def item_icon_candidates(iid: int) -> list[str]:
    """Possible sprite names for a Gatyaitem id (2-digit padded, 3-digit padded, bare)."""
    names: list[str] = []
    for nm in (f"gatyaitemD_{iid:02d}_f.png", f"gatyaitemD_{iid:03d}_f.png", f"gatyaitemD_{iid}_f.png"):
        if nm not in names:
            names.append(nm)
    return names


def resolve_item_icon_src(raw: Path, iid: int) -> Path | None:
    dirs = [raw / "BaseAssets", raw / "ImageLocal", raw / "Server" / "ImageServer"]
    for name in item_icon_candidates(iid):
        for d in dirs:
            cand = d / name
            if cand.exists() and not is_placeholder_png(cand):
                return cand
    return None


def copy_item_icon(raw: Path, assets: Path, iid: int) -> str | None:
    src = resolve_item_icon_src(raw, iid)
    if src is None:
        return None
    out_img_dir = assets / "items"
    out_img_dir.mkdir(parents=True, exist_ok=True)
    dest = out_img_dir / src.name
    if not dest.exists() or dest.stat().st_size != src.stat().st_size:
        shutil.copy2(src, dest)
    return f"/assets/items/{src.name}"


def build_items(raw: Path, assets: Path) -> list[dict]:
    res_dir = raw / "resLocal"
    out_img_dir = assets / "items"
    out_img_dir.mkdir(parents=True, exist_ok=True)

    gnames = read_csv_rows(res_dir / "GatyaitemName.csv") if (res_dir / "GatyaitemName.csv").exists() else []
    target_ids = (
        list(range(0, 6))
        + list(range(30, 45))
        + [50, 51, 52, 53, 54, 55, 56, 57, 58]
        + list(range(85, 92))
        + [105, 140, 160, 161, 164, 167, 168, 169, 170, 171, 179, 180, 181, 182, 183, 184]
        + list(range(187, 195))
    )
    items: list[dict] = []

    for iid in target_ids:
        raw_line = gnames[iid][0] if iid < len(gnames) and gnames[iid] else ""
        parts = raw_line.split("|")
        name = parts[0].strip() if parts and parts[0].strip() else f"道具 #{iid}"
        desc = " ".join(x.strip() for x in parts[1:4] if x.strip() and x.strip() != "＠")
        icon_url = copy_item_icon(raw, assets, iid)
        if 0 <= iid <= 5:
            category = "battle"
        elif iid in (55, 56, 57):
            category = "catamin"
        elif iid in (30, 31, 32, 33, 34, 41, 43):
            category = "seed"
        elif iid in (85, 86, 87, 88, 89, 90, 91, 140) or 187 <= iid <= 194:
            category = "material"
        elif 35 <= iid <= 44:
            category = "catfruit"
        elif iid in (50, 51, 52, 53, 54, 58):
            category = "catseye"
        elif iid >= 160:
            category = "catfruit"
        else:
            category = "leadership"
        items.append(
            {
                "id": iid,
                "name": name,
                "description": desc,
                "category": category,
                "icon": icon_url,
            }
        )
    return items


SHOP_CATEGORY_MAP = {
    "shop_category1": "battle",
    "shop_category2": "xp",
    "shop_category3": "catamin",
}

SHOP_XP_AMOUNTS = {80: 10000, 81: 22500, 82: 72000, 83: 150000, 84: 300000}


def build_item_shop(raw: Path, assets: Path) -> list[dict]:
    """Export the official TW Catfood item shop (14 purchasable rows, ad-watch XP row skipped)."""
    data_path = raw / "DataLocal" / "itemShopData.tsv"
    if not data_path.exists():
        return []

    gnames = read_csv_rows(raw / "resLocal" / "GatyaitemName.csv") if (raw / "resLocal" / "GatyaitemName.csv").exists() else []

    def item_name_desc(iid: int) -> tuple[str, str]:
        raw_line = gnames[iid][0] if iid < len(gnames) and gnames[iid] else ""
        parts = raw_line.split("|")
        name = parts[0].strip() if parts and parts[0].strip() else f"道具 #{iid}"
        desc = "".join(x.strip() for x in parts[1:5] if x.strip() and x.strip() != "＠")
        return name, desc

    out: list[dict] = []
    lines = data_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    for line in lines[1:]:
        if not line.strip():
            continue
        cols = line.split("\t")
        if len(cols) < 6:
            cols = line.split(",")
        if len(cols) < 6:
            continue
        shop_id = cell_int(cols[0])
        iid = cell_int(cols[1])
        bundle = cell_int(cols[2])
        price = cell_int(cols[3])
        cat_key = cols[5].strip()
        if shop_id is None or iid is None:
            continue
        if iid == 201:  # 觀看影片取得經驗值（價格 0，非購買項目）
            continue
        category = SHOP_CATEGORY_MAP.get(cat_key)
        if category is None:
            continue
        name, desc = item_name_desc(iid)
        entry: dict[str, Any] = {
            "shopId": shop_id,
            "itemId": iid,
            "name": name,
            "description": desc,
            "category": category,
            "bundleCount": int(bundle or 1),
            "priceCatfood": int(price or 0),
            "icon": copy_item_icon(raw, assets, iid),
        }
        if category == "xp":
            entry["xpAmount"] = SHOP_XP_AMOUNTS.get(iid, 10000)
        out.append(entry)
    out.sort(key=lambda o: o["shopId"])
    return out


def build_user_rank(raw: Path) -> list[dict]:
    import re
    rg_path = raw / "DataLocal" / "rankGift.csv"
    msg_path = raw / "resLocal" / "rankGiftMessage.tsv"
    if not rg_path.exists():
        return []
    msgs_by_rank: dict[int, str] = {}
    if msg_path.exists():
        for ml in msg_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            m = re.search(r"//(\d+)_2", ml)
            if m:
                rk = int(m.group(1))
                msgs_by_rank[rk] = ml.split("\t")[0].replace("<br>", " ").strip()
    out: list[dict] = []
    seen: set[int] = set()
    for row in read_csv_rows(rg_path):
        vals = [cell_int(c) for c in row if cell_int(c) is not None]
        if len(vals) < 3:
            continue
        rank, reward_id, amount = vals[0], vals[1], vals[2]
        if rank <= 0 or rank in seen:
            continue
        seen.add(rank)
        out.append(
            {
                "rank": rank,
                "rewardId": reward_id,
                "amount": amount,
                "message": msgs_by_rank.get(rank, f"使用者等級達到 {rank}"),
            }
        )
    out.sort(key=lambda x: x["rank"])
    return out


CAN_CANNON_FOUNDATION_TRAIT: dict[int, str | None] = {
    0: None,
    1: "浮",
    2: "黑",
    3: "天",
    4: "红",
    5: "僵尸",
    6: "异星",
    7: "古代",
}

CAN_CANNON_STYLE_EFFECT: dict[int, str | None] = {
    0: None,
    1: "slow",
    2: "wave",
    3: "freeze",
    4: "surge",
    5: "weaken",
    6: "toxic",
    7: "curse",
}

# Material column order in CastleRecipe_00X.csv: cols[2..9] -> itemId 85..91 + 140 (菊石)
CASTLE_MAT_IDS = [85, 86, 87, 88, 89, 90, 91, 140]
# Z-material (異次元素材) equivalents for castle Lv.11-20 upgrade recipes
CASTLE_ZMAT_IDS = [187, 188, 189, 190, 191, 192, 193, 194]


def _castle_recipe_rows(rows: list[list[str]], row_indexes: list[int], level_start: int, use_zmat: bool) -> list[dict]:
    out: list[dict] = []
    for offset, row_idx in enumerate(row_indexes):
        vals: list[int] = []
        if 0 <= row_idx < len(rows):
            vals = [cell_int(c) or 0 for c in rows[row_idx]]
        while len(vals) < 10:
            vals.append(0)
        mats: list[dict] = []
        for m_idx, item_id in enumerate(CASTLE_MAT_IDS):
            cnt = vals[2 + m_idx]
            if cnt <= 0:
                continue
            if use_zmat:
                mats.append({"itemId": CASTLE_ZMAT_IDS[m_idx], "count": max(1, (cnt + 1) // 2)})
            else:
                mats.append({"itemId": item_id, "count": cnt})
        out.append({"level": level_start + offset, "materials": mats})
    return out


def _castle_default_recipe(level: int) -> list[dict]:
    """Simple brick/feather/coal scaling used when a recipe row is empty."""
    return [
        {"itemId": 85, "count": 3 + level * 2},
        {"itemId": 86, "count": 2 + level},
        {"itemId": 87, "count": 1 + level // 2},
    ]


def build_cannons(raw: Path, assets: Path) -> list[dict]:
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"
    num_dir = raw / "Server" / "NumberServer"
    out_img_dir = assets / "cannons"
    out_img_dir.mkdir(parents=True, exist_ok=True)

    desc_by_id: dict[int, tuple[str, str, str]] = {}
    castle_desc_by_id: dict[int, list[str]] = {}
    desc_path = res_dir / "CastleRecipeDescriptions.csv"
    if desc_path.exists():
        for line in desc_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            cols = [c.strip() for c in line.split("|")]
            if len(cols) < 10:
                continue
            cid = cell_int(cols[0])
            if cid is None:
                continue
            castle_desc_by_id[cid] = cols
            name = cols[6].strip() if cols[6].strip() else cols[1].strip()
            short_desc = cols[9].replace("<br>", " ").strip()
            full_desc = cols[5].replace("<br>", " ").strip()
            desc_by_id[cid] = (name, short_desc, full_desc)

    def castle_col(cid: int, idx: int, fallback_idx: int = 5, default: str = "") -> str:
        cols = castle_desc_by_id.get(cid) or []
        if idx < len(cols) and cols[idx]:
            return cols[idx].replace("<br>", "\n").strip()
        if fallback_idx >= 0 and fallback_idx < len(cols) and cols[fallback_idx]:
            return cols[fallback_idx].replace("<br>", "\n").strip()
        return default

    colors = [
        "#38bdf8",  # 0 Normal
        "#f59e0b",  # 1 Slow Beam
        "#94a3b8",  # 2 Iron Wall
        "#facc15",  # 3 Thunderbolt
        "#06b6d4",  # 4 Waterblast
        "#fde047",  # 5 Holy Blast
        "#f97316",  # 6 Breakerblast
        "#a855f7",  # 7 Curseblast
    ]
    cannons: list[dict] = []
    for cid in range(8):
        name, short_desc, full_desc = desc_by_id.get(cid, (f"貓咪砲 #{cid}", "", ""))
        recipe_path = data_dir / f"CastleRecipe_{cid:03d}.csv"
        rows: list[list[str]] = read_csv_rows(recipe_path) if recipe_path.exists() else []

        # Legacy continuous cannon Lv.1..30 upgrade track (regular materials only)
        levels: list[dict] = []
        for lv_idx, row in enumerate(rows[:30], start=1):
            vals = [cell_int(c) or 0 for c in row]
            while len(vals) < 10:
                vals.append(0)
            mats = []
            for m_idx, item_id in enumerate(CASTLE_MAT_IDS):
                cnt = vals[2 + m_idx]
                if cnt > 0:
                    mats.append({"itemId": item_id, "count": cnt})
            levels.append({"level": lv_idx, "materials": mats})

        # Foundation (基座) / Style (裝飾) upgrade tracks: Lv.1..20 each
        if cid == 0:
            foundation_levels = _castle_recipe_rows(rows, list(range(3, 23)), 1, use_zmat=False)
            style_levels = _castle_recipe_rows(rows, list(range(3, 23)), 1, use_zmat=False)
            for lv in foundation_levels + style_levels:
                if not lv["materials"]:
                    lv["materials"] = _castle_default_recipe(lv["level"])
        else:
            low_rows = [0] + list(range(3, 12))  # 10 rows -> Lv.1..10
            z_rows = list(range(12, 22))  # 10 rows -> Lv.11..20 (異次元素材)
            foundation_levels = _castle_recipe_rows(rows, low_rows, 1, use_zmat=False) + _castle_recipe_rows(
                rows, z_rows, 11, use_zmat=True
            )
            style_levels = _castle_recipe_rows(rows, [1] + list(range(3, 12)), 1, use_zmat=False) + _castle_recipe_rows(
                rows, z_rows, 11, use_zmat=True
            )
            for lv in foundation_levels + style_levels:
                if not lv["materials"]:
                    lv["materials"] = _castle_default_recipe(lv["level"])

        # Copy sprite sheet thumbnail for UI preview
        icon_url = None
        for cand in (
            num_dir / f"nyankoCastle_000_{cid:02d}.png",
            num_dir / f"nyankoCastle_001_{cid:02d}_00.png",
        ):
            if cand.exists():
                dest = out_img_dir / cand.name
                if not dest.exists() or dest.stat().st_size != cand.stat().st_size:
                    shutil.copy2(cand, dest)
                icon_url = f"/assets/cannons/{cand.name}"
                break

        cannons.append(
            {
                "id": cid,
                "name": name,
                "shortDesc": short_desc,
                "description": full_desc,
                "color": colors[cid],
                "icon": icon_url,
                "maxLevel": max(1, len(levels)),
                "levels": levels,
                "foundationName": castle_col(cid, 7, fallback_idx=1, default=f"{name}基座"),
                "foundationShortDesc": castle_col(cid, 14, fallback_idx=-1, default="強化貓咪城基礎體力"),
                "foundationDesc": castle_col(cid, 12, fallback_idx=5),
                "foundationTrait": CAN_CANNON_FOUNDATION_TRAIT.get(cid),
                "foundationMaxLevel": 20,
                "foundationLevels": foundation_levels,
                "styleName": castle_col(cid, 8, fallback_idx=1, default=f"{name}裝飾"),
                "styleShortDesc": castle_col(cid, 15, fallback_idx=-1, default="強化貓咪城外觀與體力"),
                "styleDesc": castle_col(cid, 13, fallback_idx=5),
                "styleEffect": CAN_CANNON_STYLE_EFFECT.get(cid),
                "styleMaxLevel": 20,
                "styleLevels": style_levels,
            }
        )
    return cannons


def build_castle_mix(raw: Path) -> list[dict]:
    """Castle material transmutation recipes (5 regular materials -> 1 Z-material)."""
    data_path = raw / "DataLocal" / "CastleMixRecipe.csv"
    if not data_path.exists():
        return []

    gnames = read_csv_rows(raw / "resLocal" / "GatyaitemName.csv") if (raw / "resLocal" / "GatyaitemName.csv").exists() else []

    def item_name(iid: int) -> str:
        raw_line = gnames[iid][0] if 0 <= iid < len(gnames) and gnames[iid] else ""
        nm = raw_line.split("|")[0].strip()
        return nm or f"素材 #{iid}"

    out: list[dict] = []
    for row in read_csv_rows(data_path):
        vals = row_ints(row, 5)
        result_id, result_count, source_id, source_count = vals[0], vals[1], vals[3], vals[4]
        if result_id is None or source_id is None:
            continue
        out.append(
            {
                "resultItemId": int(result_id),
                "resultName": item_name(int(result_id)),
                "resultCount": int(result_count or 1),
                "sourceItemId": int(source_id),
                "sourceName": item_name(int(source_id)),
                "sourceCount": int(source_count or 1),
            }
        )
    return out


def build_gamatoto(raw: Path, assets: Path | None = None) -> dict:
    """Export official TW Gamatoto Expedition areas (16 zones), level XP curve, and mad-lib logs."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    # Real Gamatoto sprites/banners from the server pack -> public/assets/ui
    if assets is not None:
        ui_dir = assets / "ui"
        ui_dir.mkdir(parents=True, exist_ok=True)
        number_server = raw / "Server" / "NumberServer"
        sprite_names = ["gamatoto_001.png", "gamatoto_002.png"] + [f"gamatotoMembers_{i:03d}.png" for i in range(1, 7)]
        for fname in sprite_names:
            src = number_server / fname
            if not src.exists():
                continue
            dst = ui_dir / fname
            if dst.exists() and dst.stat().st_size == src.stat().st_size:
                continue
            shutil.copy2(src, dst)

    names: list[str] = []
    np_path = res_dir / "GamatotoExpedition_Stage_name_tw.csv"
    if np_path.exists():
        for line in np_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            nm = line.split("|")[0].strip()
            if nm:
                names.append(nm)

    level_xp: list[int] = []
    lv_path = data_dir / "GamatotoExpedition.csv"
    if lv_path.exists():
        for row in read_csv_rows(lv_path):
            v = cell_int(row[0]) if row else None
            if v is not None and v > 0:
                level_xp.append(v)

    def read_log_list(fn: str) -> list[str]:
        lp = res_dir / fn
        out_l: list[str] = []
        if lp.exists():
            for line in lp.read_text(encoding="utf-8-sig", errors="replace").splitlines():
                txt = line.split("|")[0].strip()
                if txt and txt != "＠" and not txt.startswith("//"):
                    out_l.append(txt)
        return out_l

    log_prefixes = read_log_list("GamatotoExpedition_Log_2_tw.csv")[:50]
    log_actions = read_log_list("GamatotoExpedition_Log_3_tw.csv")[:50]

    areas: list[dict] = []
    st_path = data_dir / "GamatotoExpedition_Stage.csv"
    if st_path.exists():
        for idx, row in enumerate(read_csv_rows(st_path)):
            vals = [cell_int(c) for c in row]
            if len(vals) < 35 or vals[2] is None:
                continue
            drop_ids: list[int] = []
            for col in (15, 21, 27, 33):
                if col < len(vals) and vals[col] is not None and vals[col] >= 0:
                    if vals[col] not in drop_ids:
                        drop_ids.append(vals[col])
            area = {
                "id": idx,
                "name": names[idx] if idx < len(names) else f"探險區域 #{idx + 1}",
                "unlockLevel": 1 if idx == 0 else min(50, idx * 3),
                "gamatotoXp": vals[4] or 500,
                "xpMin": (vals[10] or 100) * 12,
                "xpMax": (vals[11] or 150) * 18,
                "dropItemIds": drop_ids,
            }
            if assets is not None:
                banner = assets / "ui" / f"gama_map_{idx + 1:02d}.png"
                if banner.exists():
                    area["banner"] = f"/assets/ui/gama_map_{idx + 1:02d}.png"
            areas.append(area)
    return {
        "areas": areas,
        "levelXp": level_xp[:130],
        "logPrefixes": log_prefixes,
        "logActions": log_actions,
    }


def build_talents(
    raw: Path,
    jp_raw: Path | None = None,
    combos_data: list[dict] | None = None,
) -> dict[str, list[dict]]:
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"
    acq_path = data_dir / "SkillAcquisition.csv"
    lv_path = data_dir / "SkillLevel.csv"
    if not acq_path.exists() or not lv_path.exists():
        return {}
    combo_by_id = {int(c["id"]): c for c in (combos_data or []) if "id" in c}

    # SkillLevel.csv: row[0] = lvID, row[1..10] = NP cost per level (JP fallback first, TW overrides)
    np_table: dict[int, list[int]] = {}
    for src_lv in ([jp_raw / "DataLocal" / "SkillLevel.csv"] if jp_raw is not None else []) + [lv_path]:
        if not src_lv.exists():
            continue
        for row in read_csv_rows(src_lv)[1:]:
            if not row:
                continue
            lid = cell_int(row[0])
            if lid is None:
                continue
            costs = [int(v) for v in (cell_int(c) for c in row[1:]) if v is not None and v > 0]
            if costs:
                np_table[lid] = costs

    # SkillDescriptions.csv: JP fallback (comma-delimited) first, TW primary (pipe-delimited) overrides
    desc_map: dict[int, str] = {}
    if jp_raw is not None:
        jp_desc = jp_raw / "resLocal" / "SkillDescriptions.csv"
        if jp_desc.exists():
            for row in read_csv_rows(jp_desc)[1:]:
                if len(row) < 2:
                    continue
                tid = cell_int(row[0])
                if tid is not None and row[1].strip():
                    desc_map[tid] = row[1].replace("<br>", " · ").strip()
    desc_path = res_dir / "SkillDescriptions.csv"
    if desc_path.exists():
        for line in desc_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()[1:]:
            parts = line.split("|", 1)
            if len(parts) < 2:
                continue
            tid = cell_int(parts[0])
            if tid is not None:
                desc_map[tid] = parts[1].replace("<br>", " · ").strip()

    def parse_acq_row(row: list[str]) -> tuple[int | None, list[dict]]:
        if len(row) < 16:
            return None, []
        aid = cell_int(row[0])
        if aid is None or aid < 0:
            return None, []
        slots: list[dict] = []
        slot_idx = 0
        offset = 2
        while offset + 13 < len(row):
            ab_id = cell_int(row[offset]) or 0
            if ab_id > 0:
                max_lv = max(1, cell_int(row[offset + 1]) or 1)
                min1 = cell_int(row[offset + 2]) or 0
                max1 = cell_int(row[offset + 3]) or 0
                min2 = cell_int(row[offset + 4]) or 0
                max2 = cell_int(row[offset + 5]) or 0
                min3 = cell_int(row[offset + 6]) or 0
                max3 = cell_int(row[offset + 7]) or 0
                min4 = cell_int(row[offset + 8]) or 0
                max4 = cell_int(row[offset + 9]) or 0
                text_id = cell_int(row[offset + 10]) or 0
                lv_id = cell_int(row[offset + 11]) or 1
                limit = cell_int(row[offset + 13]) or 0
                costs = np_table.get(lv_id, [25] + [10] * (max_lv - 1))[:max_lv]
                if len(costs) < max_lv:
                    costs = costs + [costs[-1] if costs else 15] * (max_lv - len(costs))
                desc_text = desc_map.get(text_id, f"本能 #{ab_id}")
                if ab_id == 73:
                    combo_obj = combo_by_id.get(min1)
                    if combo_obj:
                        desc_text = f"解放貓聯組「{combo_obj['name']}」（{combo_obj['effectName']}{combo_obj['levelLabel']}）"
                    else:
                        desc_text = desc_text.replace("%s", f"聯組 #{min1}")
                slots.append(
                    {
                        "slotIndex": slot_idx,
                        "abilityId": ab_id,
                        "maxLv": max_lv,
                        "min1": min1,
                        "max1": max1,
                        "min2": min2,
                        "max2": max2,
                        "min3": min3,
                        "max3": max3,
                        "min4": min4,
                        "max4": max4,
                        "textId": text_id,
                        "description": desc_text,
                        "npCosts": costs,
                        "isUltra": limit == 1,
                    }
                )
            slot_idx += 1
            offset += 14
        return aid, slots

    # SkillAcquisition.csv: col 0 = assetId (0-based!), col 1 = typeID, then groups of 14 cols per talent slot (up to 8 slots)
    talents_by_asset: dict[str, list[dict]] = {}
    for row in read_csv_rows(acq_path)[1:]:
        aid, slots = parse_acq_row(row)
        if aid is not None and slots:
            talents_by_asset[str(aid)] = slots

    # Supplement newly added JP 16.0.3 talent sets (e.g. 241, 467, 468, 469, 660) & new Ultra Talents (e.g. 358)
    if jp_raw is not None:
        jp_acq = jp_raw / "DataLocal" / "SkillAcquisition.csv"
        if jp_acq.exists():
            for row in read_csv_rows(jp_acq)[1:]:
                aid, slots = parse_acq_row(row)
                if aid is None or not slots:
                    continue
                key = str(aid)
                existing = talents_by_asset.get(key)
                if existing is None or len(slots) > len(existing):
                    talents_by_asset[key] = slots

    return talents_by_asset


MEDAL_UNKNOWN_ICON_FALLBACK = "/assets/medals/medal_unknown_000.png"
MEDAL_ICON_FALLBACK = "/assets/medals/medal_get000.png"


def _medal_category(name: str, maps: list[int]) -> str:
    ms = {int(m) for m in maps if isinstance(m, (int, float))}
    if "世界篇" in name:
        return "eoc"
    if "未來篇" in name:
        return "itf"
    if "宇宙篇" in name:
        return "cotc"
    if "奪還" in name:
        return "outbreak"
    if "擊破" in name and ("生命體" in name or "侵略者" in name):
        return "ul"
    if "真・傳說的貓咪" in name or "超生命體" in name:
        return "ul"
    if any(3000 <= m <= 3002 for m in ms):
        return "eoc"
    if any(3003 <= m <= 3005 for m in ms):
        return "itf"
    if any(3006 <= m <= 3008 for m in ms):
        return "cotc"
    if any(20000 <= m <= 22999 for m in ms):
        return "outbreak"
    if any(13000 <= m <= 13199 for m in ms) or any(24000 <= m <= 24199 for m in ms):
        return "ul"
    if any(34000 <= m <= 34199 for m in ms):
        return "zl"
    if ms & {7000, 7006, 16000, 33000}:
        return "tower"
    if "傳說的貓咪" in name:
        return "sol"
    if ms and all(0 <= m <= 48 for m in ms):
        return "sol"
    if ms:
        return "event"
    return "special"


def build_medals(raw: Path, assets: Path) -> list[dict]:
    """Medal list (DataLocal/medallist.json) + names (resLocal/medalname.tsv) + copied PNGs."""
    list_path = raw / "DataLocal" / "medallist.json"
    if not list_path.exists():
        return []
    try:
        payload = json.loads(list_path.read_text(encoding="utf-8-sig", errors="replace"))
    except Exception:
        return []
    items = payload.get("iconID") if isinstance(payload, dict) else payload
    if not isinstance(items, list):
        return []

    names: list[str] = []
    names_path = raw / "resLocal" / "medalname.tsv"
    if names_path.exists():
        for line in names_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            if not line.strip():
                continue
            cols = line.split("\t")
            nm = cols[0].strip()
            desc = cols[1].strip() if len(cols) > 1 else ""
            names.append(nm if not desc else f"{nm}|{desc}")

    out_dir = assets / "medals"
    out_dir.mkdir(parents=True, exist_ok=True)
    for src_dir in (raw / "ImageLocal", raw / "Server" / "ImageServer"):
        if not src_dir.exists():
            continue
        for src in sorted(src_dir.glob("medal_*.png")):
            dest = out_dir / src.name
            if dest.exists() and dest.stat().st_size == src.stat().st_size:
                continue
            try:
                shutil.copy2(src, dest)
            except Exception:
                pass

    existing = {f.name for f in out_dir.glob("*.png")} if out_dir.exists() else set()

    medals: list[dict] = []
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        raw_name = names[idx] if idx < len(names) else ""
        if "|" in raw_name:
            name, description = raw_name.split("|", 1)
        else:
            name, description = raw_name, ""
        name = name.strip() or f"勳章 #{idx}"
        description = description.strip()
        grade = int(item.get("grade") or 0)
        line = int(item.get("line") or 0)
        maps = item.get("map") or []
        maps = [int(m) for m in maps if isinstance(m, (int, float))]

        icon_file = f"medal_{idx:03d}.png"
        icon = f"/assets/medals/{icon_file}" if icon_file in existing else MEDAL_ICON_FALLBACK
        unknown_file = f"medal_unknown_{grade:03d}.png"
        unknown_icon = f"/assets/medals/{unknown_file}" if unknown_file in existing else MEDAL_UNKNOWN_ICON_FALLBACK

        medals.append(
            {
                "id": idx,
                "name": name,
                "description": description,
                "grade": grade,
                "line": line,
                "icon": icon,
                "unknownIcon": unknown_icon,
                "mapIds": maps,
                "treasureGrade": item.get("treasure"),
                "category": _medal_category(name, maps),
            }
        )
    return medals


OFFICIAL_MISSION_CATEGORY = {0: "main", 1: "weekly", 2: "monthly"}

_PROGRESS_RE = re.compile(r"[（(]完成度%d/%d[）)]")


def build_official_missions(raw: Path, units: list[dict] | None = None) -> list[dict]:
    """Official mission list (Mission_Data + Mission_Condition + localized names + real reward labels)."""
    data_path = raw / "DataLocal" / "Mission_Data.csv"
    cond_path = raw / "DataLocal" / "Mission_Condition.csv"
    name_path = raw / "resLocal" / "Mission_Name.csv"
    if not data_path.exists() or not cond_path.exists():
        return []

    item_names: list[str] = []
    item_name_path = raw / "resLocal" / "GatyaitemName.csv"
    if item_name_path.exists():
        item_names = [l.split("|")[0].strip() for l in item_name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()]

    unit_by_asset = {int(u["assetId"]): u for u in (units or [])}

    names: dict[int, str] = {}
    if name_path.exists():
        for line in name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            if "|" not in line:
                continue
            raw_id, _, txt = line.partition("|")
            mid = cell_int(raw_id)
            if mid is None:
                continue
            txt = txt.strip()
            if txt:
                names[mid] = txt

    cond_by_id: dict[int, list[str]] = {}
    for row in read_csv_rows(cond_path):
        mid = cell_int(row[0]) if row else None
        if mid is None:
            continue
        cond_by_id[mid] = row

    def reward_label(category: int, item_id: int, count: int) -> str:
        name = item_names[item_id].strip() if 0 <= item_id < len(item_names) else ""
        if category == 0:
            if item_id == 6:
                return f"XP +{count:,}"
            if item_id == 22:
                return f"貓罐頭 +{count:,}"
            if name:
                return f"{name} ×{count:,}"
            return f"道具 #{item_id} ×{count:,}"
        if category == 1:
            u = unit_by_asset.get(item_id)
            if u is not None:
                return f'解鎖角色：{u["name"]}'
            return f"解鎖角色 #{item_id}"
        if category == 2:
            u = unit_by_asset.get(item_id)
            forms = (u or {}).get("forms") or []
            if len(forms) > 2 and forms[2].get("name"):
                return f'解鎖三階：{forms[2]["name"]}'
            if u is not None:
                return f'解鎖三階：{u["name"]}'
            return f"解鎖三階 #{item_id}"
        if category == 4:
            return f"活動入場券 ×{max(1, count)}"
        if name:
            return f"{name} ×{count:,}"
        return f"道具 #{item_id} ×{count:,}"

    out: list[dict] = []
    for row in read_csv_rows(data_path):
        vals = row_ints(row, 7)
        mid = vals[0]
        if mid is None:
            continue
        priority = int(vals[2] or 0)
        reward_category = int(vals[4] or 0)
        reward_item = int(vals[5] or 0)
        reward_count = int(vals[6] or 0)
        cond = cond_by_id.get(int(mid))
        if cond is None:
            continue
        cvals = row_ints(cond, 6)
        mission_type = cvals[1]
        conditions_type = cvals[2]
        progress_count = int(cvals[4] or 0)
        condition_values = [int(v) for v in cvals[5:] if v is not None]

        raw_text = names.get(int(mid), "")
        if not raw_text.strip():
            continue
        text = raw_text.replace("<br>", "\n")
        text = _PROGRESS_RE.sub("", text)
        text = text.replace("%@", "目標")
        text = text.replace("%d", str(progress_count))
        text = "\n".join(seg.strip() for seg in text.split("\n"))
        text = re.sub(r"\n{3,}", "\n\n", text).strip()
        if not text:
            continue

        lines = [seg for seg in text.split("\n") if seg.strip()]
        title = lines[0][:42] if lines else f"任務 #{mid}"
        category = OFFICIAL_MISSION_CATEGORY.get(int(mission_type or 0), "special")

        out.append(
            {
                "id": int(mid),
                "title": title,
                "description": text,
                "category": category,
                "conditionsType": int(conditions_type or 0),
                "progressTarget": progress_count,
                "conditionValues": condition_values,
                "rewardItemId": reward_item,
                "rewardCount": reward_count,
                "rewardCategory": reward_category,
                "rewardLabel": reward_label(reward_category, reward_item, reward_count),
                "priority": priority,
            }
        )
    out.sort(key=lambda m: (m["priority"], m["id"]))
    return out


TRAIT_ENGINE_MAP = {
    0: "红",
    1: "浮",
    2: "黑",
    3: "钢",
    4: "天",
    5: "异星",
    6: "僵尸",
    7: "古代",
    8: "无属性",
    9: "魔女",
    10: "使徒",
    11: "魔",
}

TRAIT_TW_MAP = {
    0: "紅色",
    1: "飄浮",
    2: "黑色",
    3: "鋼鐵",
    4: "天使",
    5: "異星",
    6: "不死",
    7: "古代",
    8: "無屬性",
    9: "魔女",
    10: "使徒",
    11: "惡魔",
}

ORB_CONTENT_NAMES = {
    0: "攻擊力上升",
    1: "傷害減輕",
    2: "善於攻擊",
    3: "超大傷害",
    4: "很耐打",
    5: "生產金額減輕",
    6: "抗擊退",
    7: "抗動作停止",
    8: "抗動作變慢",
    9: "抗攻擊力下降",
    10: "體力低時攻防強化",
    11: "移動速度上升",
    12: "抗波動傷害",
    13: "死後小烈波",
    14: "抗烈波傷害",
    15: "抗古代詛咒",
    16: "抗毒擊傷害",
    17: "擊破護盾強化",
    18: "死亡返還金錢",
    19: "再生產時間縮短",
    20: "抗傳送",
    21: "抗爆波傷害",
    22: "擊倒敵人金錢增加",
    23: "死前存活",
    24: "會心一擊率上升",
    25: "渾身一擊率上升",
}


def _fmt_num(x: float) -> str:
    text = f"{x:.4f}".rstrip("0").rstrip(".")
    return text or "0"


def _orb_description(content: int, values: list[int]) -> str:
    v = values or [0]
    v0 = int(v[0])
    v1 = int(v[1]) if len(v) > 1 else 0
    templates = {
        0: f"攻擊力上升 {_fmt_num(v0 / 25)}%",
        1: f"受到的傷害減輕 {v0}%",
        2: f"善於攻擊強化（攻擊倍率 +{_fmt_num(v0 / 1000)}、減傷 +{v1}%）",
        3: f"超大傷害強化（傷害倍率 +{_fmt_num(v0 / 300)}）",
        4: f"很耐打（受到的傷害減少 {v0}%）",
        5: f"生產金額減少 {v0}%",
        6: f"抵抗擊退 {v0}%",
        7: f"抵抗動作停止 {v0}%",
        8: f"抵抗動作變慢 {v0}%",
        9: f"抵抗攻擊力下降 {v0}%",
        10: f"體力低於 {v1}% 時攻擊力上升 {v0}%",
        11: f"移動速度上升 {v0}%",
        12: f"減輕波動傷害 {v0}%",
        13: f"死亡時有 {v0}% 機率產生 Lv.1 小烈波（{v1} 幀）",
        14: f"減輕烈波傷害 {v0}%",
        15: f"抵抗古代詛咒 {v0}%",
        16: f"減輕毒擊傷害 {v0}%",
        17: f"擊破護盾強化 {v0}%",
        18: f"死亡時返還 {v0}% 生產金額",
        19: f"再生產時間縮短 {v0}%",
        20: f"抵抗傳送 {v0}%",
        21: f"減輕爆波傷害 {v0}%",
        22: f"擊倒敵人獲得金錢增加 {v0}%",
        23: f"死前存活機率 {v0}%",
        24: f"會心一擊率上升 {v0}%",
        25: f"渾身一擊率上升 {v0}%",
    }
    return templates.get(content, f"效果值 {v0}")


def build_talent_orbs(raw: Path, jp_raw: Path | None = None) -> dict:
    """Talent orb catalog (equipmentlist.json) + grade table + per-cat slot counts."""
    data_dir = raw / "DataLocal"
    list_path = data_dir / "equipmentlist.json"
    if not list_path.exists():
        return {"grades": [], "orbs": [], "slotsByAsset": {}}
    try:
        payload = json.loads(list_path.read_text(encoding="utf-8-sig", errors="replace"))
    except Exception:
        return {"grades": [], "orbs": [], "slotsByAsset": {}}
    raw_orbs = payload.get("ID") if isinstance(payload, dict) else payload
    if not isinstance(raw_orbs, list):
        raw_orbs = []

    grade_labels = "DCBAS"
    grades: list[dict] = []
    grade_path = data_dir / "equipmentgrade.csv"
    if grade_path.exists():
        for line in grade_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            if not line.strip() or line.strip().startswith("//"):
                continue
            cols = [c.strip() for c in line.split(",")]
            if len(cols) < 4:
                continue
            merge = cell_int(cols[0])
            sell = cell_int(cols[1])
            remove = cell_int(cols[2])
            label = cols[3].strip().upper()
            if label not in grade_labels:
                continue
            grades.append(
                {
                    "gradeId": grade_labels.index(label),
                    "label": label,
                    "mergeCount": int(merge if merge is not None else -1),
                    "sellNp": int(sell or 0),
                    "removeNp": int(remove or 0),
                }
            )
    grades.sort(key=lambda g: g["gradeId"])

    orbs: list[dict] = []
    for idx, entry in enumerate(raw_orbs):
        if not isinstance(entry, dict):
            continue
        grade = int(entry.get("gradeID") or 0)
        grade = max(0, min(4, grade))
        content = int(entry.get("content") or 0)
        values = [int(x) for x in (entry.get("value") or [])]
        attr = entry.get("attribute")
        trait_engine = TRAIT_ENGINE_MAP.get(int(attr)) if isinstance(attr, (int, float)) else None
        trait_tw = TRAIT_TW_MAP.get(int(attr)) if isinstance(attr, (int, float)) else None
        label = grade_labels[grade]
        content_name = ORB_CONTENT_NAMES.get(content, f"效果 {content}")
        name = f"對{trait_tw}・{content_name}【{label}】" if trait_tw else f"{content_name}【{label}】"
        desc = _orb_description(content, values)
        if trait_tw:
            desc = f"對{trait_tw}屬性敵人：{desc}"
        orb: dict[str, Any] = {
            "id": idx,
            "gradeId": grade,
            "gradeLabel": label,
            "content": content,
            "contentName": content_name,
            "values": values,
            "name": name,
            "description": desc,
        }
        if trait_engine:
            orb["attribute"] = trait_engine
            orb["traitName"] = trait_tw
        orbs.append(orb)

    slots_by_asset: dict[str, int] = {}
    for slot_path in [data_dir / "equipmentslot.csv"] + (
        [jp_raw / "DataLocal" / "equipmentslot.csv"] if jp_raw is not None else []
    ):
        if not slot_path.exists():
            continue
        for line in slot_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            if not line.strip() or line.strip().startswith("//"):
                continue
            cols = [c.strip() for c in line.split(",")]
            if len(cols) < 2:
                continue
            aid = cell_int(cols[0])
            slots = cell_int(cols[1])
            if aid is None or slots is None:
                continue
            k = str(int(aid))
            slots_by_asset[k] = max(slots_by_asset.get(k, 0), int(slots))

    return {"grades": grades, "orbs": orbs, "slotsByAsset": slots_by_asset}


def build_catfruit_stages(raw: Path) -> list[dict]:
    data_dir = raw / "DataLocal"
    # Official Weekday Catfruit Maps: RS097 Green, RS098 Purple, RS099 Red, RS100 Blue, RS101 Yellow, RS162 Elder
    specs = [
        (98, "進化的紫色貓薄荷", 30, 35, 40, "#a855f7", [(0, "初級", 50), (1, "上級", 100), (2, "超上級", 200)]),
        (99, "進化的紅色貓薄荷", 31, 36, 40, "#ef4444", [(0, "初級", 50), (1, "上級", 100), (2, "超上級", 200)]),
        (100, "進化的藍色貓薄荷", 32, 37, 40, "#3b82f6", [(0, "初級", 50), (1, "上級", 100), (2, "超上級", 200)]),
        (97, "進化的綠色貓薄荷", 33, 38, 40, "#22c55e", [(0, "初級", 50), (1, "上級", 100), (2, "超上級", 200)]),
        (101, "進化的黃色貓薄荷", 34, 39, 40, "#eab308", [(0, "初級", 50), (1, "上級", 100), (2, "超上級", 200)]),
        (162, "進化的古代貓薄荷", 41, 42, 40, "#84cc16", [(0, "極難", 200)]),
    ]
    out: list[dict] = []
    idx = 0
    for rs_num, title, seed_id, fruit_id, epic_id, color, diffs in specs:
        for sub_idx, diff_label, energy in diffs:
            csv_path = data_dir / f"stageRS{rs_num:03d}_{sub_idx:02d}.csv"
            if not csv_path.exists():
                continue
            rows = read_csv_rows(csv_path)
            if len(rows) < 2:
                continue
            meta = [cell_int(c) or 0 for c in rows[0]]
            hdr = [cell_int(c) or 0 for c in rows[1]]
            while len(hdr) < 9:
                hdr.append(0)
            waves: list[dict] = []
            for row in rows[2:]:
                w = parse_stage_wave_row(row)
                if w is not None:
                    waves.append(w)
            st_cf: dict[str, Any] = {
                "id": idx,
                "code": f"cf-{rs_num}-{sub_idx}",
                "name": f"{title}（{diff_label}）",
                "difficulty": diff_label,
                "color": color,
                "seedItemId": seed_id,
                "fruitItemId": fruit_id,
                "epicItemId": epic_id,
                "fruitChance": 0.35 if sub_idx == 0 else (0.58 if sub_idx == 1 else 0.78),
                "epicChance": 0.08 if sub_idx == 0 else (0.16 if sub_idx == 1 else 0.25),
                "energy": energy,
                "width": hdr[0] or 4000,
                "baseHp": hdr[1] or 10000,
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5] or 10,
                "castleId": meta[0] if meta else hdr[6],
                "bgmId": 3,
                "bossBgmHpPercent": 0,
                "bossBgmId": 4,
                "waves": waves,
            }
            if len(meta) > 1 and meta[1] == 1:
                st_cf["noContinues"] = True
            out.append(st_cf)
            idx += 1
    return out


# Authentic TW 15.7.0 Rare / Series / Festival / Platinum / Legend capsules.
# "row" indexes the official DataLocal/GatyaDataSetR1.csv banner row (assetId lists per rarity).
GACHA_BANNERS: list[dict] = [
    {
        "id": "rare",
        "name": "超激精選轉蛋",
        "subtitle": "稀有・激稀有・超激稀有（11連必中超激）",
        "row": 1056,
        "banner": "gatya_bnr1056.png",
        "guaranteedUber": True,
    },
    {
        "id": "uberfest",
        "name": "超級貓咪祭",
        "subtitle": "全系列超激稀有總動員 · 超激機率 9%！",
        "row": 1033,
        "banner": "gatya_bnr1033.png",
        "isFestival": True,
        "uberRate": 9.0,
        "guaranteedUber": False,
    },
    {
        "id": "epicfest",
        "name": "極度貓咪祭",
        "subtitle": "極度豪華的超激稀有陣容 · 超激機率 9%！",
        "row": 1051,
        "banner": "gatya_bnr1051.png",
        "isFestival": True,
        "uberRate": 9.0,
        "guaranteedUber": False,
    },
    {
        "id": "dynamites",
        "name": "超激動感貓咪軍團",
        "subtitle": "動感貓咪軍團系列 · 11連必中超激",
        "row": 1068,
        "banner": "gatya_bnr1068.png",
        "series": "dynamites",
        "guaranteedUber": True,
    },
    {
        "id": "vajiras",
        "name": "戰國武神巴薩拉斯",
        "subtitle": "戰國武神系列 · 11連必中超激",
        "row": 1044,
        "banner": "gatya_bnr1044.png",
        "series": "vajiras",
        "guaranteedUber": True,
    },
    {
        "id": "galaxy",
        "name": "電腦學園銀河美少女",
        "subtitle": "電腦學園系列 · 11連必中超激",
        "row": 1026,
        "banner": "gatya_bnr1026.png",
        "series": "galaxy",
        "guaranteedUber": True,
    },
    {
        "id": "dragon",
        "name": "超破壞大帝龍皇因佩拉斯",
        "subtitle": "龍皇系列 · 11連必中超激",
        "row": 1060,
        "banner": "gatya_bnr1060.png",
        "series": "dragon",
        "guaranteedUber": True,
    },
    {
        "id": "ultra_souls",
        "name": "超古代勇者超級靈魂",
        "subtitle": "超古代勇者系列 · 11連必中超激",
        "row": 1084,
        "banner": "gatya_bnr1084.png",
        "series": "ultra_souls",
        "guaranteedUber": True,
    },
    {
        "id": "dark_heroes",
        "name": "逆襲的英雄黑暗英雄",
        "subtitle": "黑暗英雄系列 · 11連必中超激",
        "row": 1080,
        "banner": "gatya_bnr1080.png",
        "series": "dark_heroes",
        "guaranteedUber": True,
    },
    {
        "id": "pixies",
        "name": "大精靈元素小精靈",
        "subtitle": "元素精靈系列 · 11連必中超激",
        "row": 1079,
        "banner": "gatya_bnr1079.png",
        "series": "pixies",
        "guaranteedUber": True,
    },
    {
        "id": "girls_monsters",
        "name": "絕命美少女怪物萌娘隊",
        "subtitle": "美少女怪物系列 · 11連必中超激",
        "row": 1016,
        "banner": "gatya_bnr1016.png",
        "series": "girls_monsters",
        "guaranteedUber": True,
    },
    {
        "id": "nekoluga",
        "name": "傳說中的不明貓一族",
        "subtitle": "不明貓一族系列 · 11連必中超激",
        "row": 1077,
        "banner": "gatya_bnr1077.png",
        "series": "nekoluga",
        "guaranteedUber": True,
    },
    {
        "id": "platinum",
        "name": "白金轉蛋",
        "subtitle": "100% 必出超激稀有！",
        "row": 1009,
        "banner": "gatya_bnr1009.png",
        "singleCost": 300,
        "multiCost": 3000,
        "multiCount": 10,
        "rates": {"uber_rare": 100.0},
        "guaranteedUber": True,
    },
    {
        "id": "legend_selection",
        "name": "傳說稀有精選",
        "subtitle": "傳說稀有 0.3% · 超激稀有 10%！",
        "row": 1049,
        "banner": "gatya_bnr1049.png",
        "guaranteedUber": True,
        "rates": {"rare": 64.7, "super_rare": 25.0, "uber_rare": 10.0, "legend_rare": 0.3},
    },
]


def build_gacha_pools(raw: Path, units: list[dict], assets: Path | None = None, jp_raw: Path | None = None) -> list[dict]:
    data_dir = raw / "DataLocal"

    def ui_dir_asset(filename: str | None) -> str | None:
        """Return the /assets/ui/... URL only when the banner PNG really exists."""
        if not filename or assets is None:
            return None
        if (assets / "ui" / filename).exists():
            return f"/assets/ui/{filename}"
        return None

    # Filter to units that have valid icons (playable real cats, excluding dummy/collab placeholders)
    unit_by_asset = {u["assetId"]: u for u in units if u.get("icon")}

    # Normal capsule pool from GatyaDataSetN1.csv row 0
    n_ids: list[int] = []
    n_path = data_dir / "GatyaDataSetN1.csv"
    if n_path.exists():
        rows = read_csv_rows(n_path)
        if rows:
            for c in rows[0]:
                v = cell_int(c)
                if v is not None and v >= 0 and v in unit_by_asset:
                    n_ids.append(v)
    if not n_ids:
        n_ids = [i for i in range(9) if i in unit_by_asset]

    # Collect Rare / Super Rare / Uber Rare / Legend Rare pools from GatyaDataSetR1.csv + unit rarities
    r_seen: set[int] = set()
    r1_rows: list[list[str]] = []
    r_path = data_dir / "GatyaDataSetR1.csv"
    if r_path.exists():
        r1_rows = read_csv_rows(r_path)
        for row in r1_rows:
            for c in row:
                v = cell_int(c)
                if v is not None and v >= 0 and v in unit_by_asset:
                    r_seen.add(v)
    jp_r1_rows: list[list[str]] = []
    if jp_raw is not None and (jp_raw / "DataLocal" / "GatyaDataSetR1.csv").exists():
        jp_r1_rows = read_csv_rows(jp_raw / "DataLocal" / "GatyaDataSetR1.csv")
        for row in jp_r1_rows[len(r1_rows) :]:
            for c in row:
                v = cell_int(c)
                if v is not None and v >= 0 and v in unit_by_asset:
                    r_seen.add(v)

    rare_ids = sorted(aid for aid in r_seen if unit_by_asset[aid]["rarity"] == "rare")
    super_ids = sorted(aid for aid in r_seen if unit_by_asset[aid]["rarity"] == "super_rare")
    uber_ids = sorted(aid for aid in r_seen if unit_by_asset[aid]["rarity"] == "uber_rare")
    legend_ids = sorted(aid for aid in r_seen if unit_by_asset[aid]["rarity"] == "legend_rare")

    def row_ids(row_idx: int, src_rows: list[list[str]] | None = None) -> list[int]:
        table = r1_rows if src_rows is None else src_rows
        if not (0 <= row_idx < len(table)):
            return []
        out: list[int] = []
        seen: set[int] = set()
        for c in table[row_idx]:
            v = cell_int(c)
            if v is not None and v >= 0 and v in unit_by_asset and v not in seen:
                seen.add(v)
                out.append(v)
        return out

    pools_out: list[dict] = [
        {
            "id": "normal",
            "name": "貓咪轉蛋",
            "subtitle": "基本貓咪 +1 強化（銀券）",
            "currency": "normalTicket",
            "singleCost": 1,
            "multiCost": 10,
            "multiCount": 10,
            "rates": {"normal": 100.0},
            "pools": {"normal": n_ids},
            "banner": None,
        }
    ]

    for spec in GACHA_BANNERS:
        bid = spec["id"]
        ids = row_ids(int(spec["row"]))
        by_rarity: dict[str, list[int]] = {"rare": [], "super_rare": [], "uber_rare": [], "legend_rare": []}
        for aid in ids:
            rar = unit_by_asset[aid]["rarity"]
            if rar in by_rarity:
                by_rarity[rar].append(aid)

        # Include JP 16.0.3 new festival Uber u=886 (悠久の冒険者エターニス) in global festival & Platinum pools
        if jp_raw is not None and 886 in unit_by_asset and bid in ("rare", "uberfest", "epicfest", "platinum"):
            if 886 not in by_rarity["uber_rare"]:
                by_rarity["uber_rare"].insert(0, 886)

        is_platinum = bid == "platinum"
        if not is_platinum:
            if not by_rarity["rare"]:
                by_rarity["rare"] = rare_ids
            if not by_rarity["super_rare"]:
                by_rarity["super_rare"] = super_ids
        if not by_rarity["uber_rare"]:
            by_rarity["uber_rare"] = uber_ids

        pools: dict[str, list[int]] = {}
        if is_platinum:
            pools["uber_rare"] = by_rarity["uber_rare"]
        else:
            pools["rare"] = by_rarity["rare"]
            pools["super_rare"] = by_rarity["super_rare"]
            pools["uber_rare"] = by_rarity["uber_rare"]
            if by_rarity["legend_rare"]:
                pools["legend_rare"] = by_rarity["legend_rare"]

        if spec.get("rates"):
            rates = dict(spec["rates"])
        elif spec.get("isFestival"):
            rates = {"rare": 65.0, "super_rare": 26.0, "uber_rare": float(spec.get("uberRate", 9.0))}
        else:
            rates = {"rare": 70.0, "super_rare": 25.0, "uber_rare": 5.0}
        if not is_platinum and pools.get("legend_rare") and "legend_rare" not in rates:
            rates["legend_rare"] = 0.3
            rates["rare"] = round(rates["rare"] - 0.3, 1)

        featured = [aid for aid in by_rarity["uber_rare"] + by_rarity["legend_rare"] if aid in ids][:6]
        if not featured:
            featured = (by_rarity["uber_rare"] + by_rarity["legend_rare"])[:6]

        banner_path = ui_dir_asset(spec.get("banner")) if spec.get("banner") else None

        entry: dict[str, Any] = {
            "id": bid,
            "name": spec["name"],
            "subtitle": "使用白金轉蛋券 · 100% 必出超激稀有！" if is_platinum else spec["subtitle"],
            "currency": "platinumTicket" if is_platinum else "catfood",
            "ticketType": "platinumTicket" if is_platinum else "rareTicket",
            "singleCost": 1 if is_platinum else int(spec.get("singleCost", 150)),
            "multiCost": 1 if is_platinum else int(spec.get("multiCost", 1500)),
            "multiCount": 1 if is_platinum else int(spec.get("multiCount", 11)),
            "guaranteedUber": bool(spec.get("guaranteedUber", False)),
            "rates": rates,
            "pools": pools,
            "banner": banner_path,
            "featuredAssetIds": featured,
        }
        if spec.get("series"):
            entry["series"] = spec["series"]
        if spec.get("isFestival"):
            entry["isFestival"] = True
        pools_out.append(entry)

    # JP 16.0.3 Exclusive Selection Banner (collectible JP-only collab/promo/16.0 cats; Prison cats 882..885 drop from Prison Break stages)
    if jp_raw is not None:
        prison_drop_ids = {882, 883, 884, 885}
        jp_pools: dict[str, list[int]] = {
            "special": [],
            "rare": [],
            "super_rare": [],
            "uber_rare": [],
            "legend_rare": [],
        }
        for u in units:
            aid = u["assetId"]
            if not u.get("jpOnly") or not u.get("icon") or aid in prison_drop_ids:
                continue
            nm = str(u.get("name") or "")
            # Exclude internal numeric dummy rows (e.g. 156-1, 183-1, 789-1, 888_1)
            if re.match(r"^\d+[-_]\d+$", nm) or nm.startswith("貓 "):
                continue
            rar = u["rarity"]
            if rar in jp_pools:
                jp_pools[rar].append(aid)

        # Supplement JP Super Selection row 1089 super rares so super_rare pool has authentic variety alongside u=235
        row_1089 = row_ids(1089, jp_r1_rows)
        for aid in row_1089:
            if unit_by_asset[aid]["rarity"] == "super_rare" and aid not in jp_pools["super_rare"]:
                jp_pools["super_rare"].append(aid)
        if not jp_pools["super_rare"]:
            jp_pools["super_rare"] = super_ids

        if jp_pools["uber_rare"]:
            jp_featured = [aid for aid in (886, 881, 880, 879, 878, 762, 236, 89, 90) if aid in unit_by_asset][:6]
            jp_rates: dict[str, float] = {
                "special": 35.0,
                "rare": 35.0,
                "super_rare": 20.0,
                "uber_rare": 9.5,
                "legend_rare": 0.5,
            }
            if not jp_pools["legend_rare"]:
                jp_rates.pop("legend_rare")
                jp_rates["uber_rare"] = 10.0
                jp_pools.pop("legend_rare")
            pools_out.append(
                {
                    "id": "jp_exclusive",
                    "name": "日服限定・16.0超選拔祭",
                    "subtitle": "日服 16.0 限定超激・聯動復刻大集合（11連必中超激）",
                    "currency": "catfood",
                    "ticketType": "rareTicket",
                    "singleCost": 150,
                    "multiCost": 1500,
                    "multiCount": 11,
                    "guaranteedUber": True,
                    "isFestival": True,
                    "rates": jp_rates,
                    "pools": jp_pools,
                    "banner": ui_dir_asset("gatya_bnr1089.png") or ui_dir_asset("gatya_bnr1056.png"),
                    "featuredAssetIds": jp_featured,
                }
            )

    return pools_out


def build_combos(raw: Path, jp_raw: Path | None = None) -> list[dict]:
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"
    data_path = data_dir / "NyancomboData.csv"
    if not data_path.exists():
        return []

    names: list[str] = []
    name_path = res_dir / "Nyancombo_tw.csv"
    if name_path.exists():
        names = [l.split("|")[0].strip() for l in name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()]

    jp_names: list[str] = []
    if jp_raw is not None and (jp_raw / "resLocal" / "Nyancombo_ja.csv").exists():
        jp_names = [row[0].strip() if row else "" for row in read_csv_rows(jp_raw / "resLocal" / "Nyancombo_ja.csv")]

    effect_names: list[str] = []
    eff_path = res_dir / "Nyancombo1_tw.csv"
    if eff_path.exists():
        effect_names = [l.split("|")[0].strip() for l in eff_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()]

    level_names: list[str] = []
    lv_path = res_dir / "Nyancombo2_tw.csv"
    if lv_path.exists():
        level_names = [l.split("|")[0].strip() for l in lv_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()]

    params: list[list[int]] = []
    param_path = data_dir / "NyancomboParam.tsv"
    if param_path.exists():
        for line in param_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            cols = [cell_int(c) or 0 for c in line.split("\t") if c.strip() != ""]
            params.append(cols)

    def parse_combo_row(idx: int, row: list[str], prefer_jp_name: bool = False) -> dict | None:
        if len(row) < 15:
            return None
        vals = [cell_int(c) if cell_int(c) is not None else -1 for c in row[:16]]
        name_id = vals[0]
        unlock_flag = vals[1]
        # PONOS NyancomboData.csv marks removed/deprecated combos with col[1] < 0 (126 retired combos)
        if name_id < 0 or unlock_flag < 0:
            return None
        reqs: list[dict] = []
        for pair in range(5):
            aid = vals[3 + pair * 2]
            min_form = vals[4 + pair * 2]
            if aid >= 0:
                reqs.append({"assetId": aid, "minForm": max(0, min_form)})
        if not reqs:
            return None
        effect_id = vals[13]
        level_id = vals[14]
        value = 0
        if 0 <= effect_id < len(params) and 0 <= level_id < len(params[effect_id]):
            value = params[effect_id][level_id]
        tw_nm = names[idx] if 0 <= idx < len(names) else ""
        jp_nm = jp_names[idx] if 0 <= idx < len(jp_names) else ""
        if not prefer_jp_name and not is_placeholder_text(tw_nm):
            cname = tw_nm
        elif not is_placeholder_text(jp_nm):
            cname = jp_nm
        elif not is_placeholder_text(tw_nm):
            cname = tw_nm
        else:
            cname = f"聯組 #{idx}"
        return {
            "id": idx,
            "name": cname,
            "requirements": reqs,
            "effectId": effect_id,
            "effectName": effect_names[effect_id] if 0 <= effect_id < len(effect_names) else f"效果 {effect_id}",
            "levelId": level_id,
            "levelLabel": level_names[level_id] if 0 <= level_id < len(level_names) else f"Lv{level_id + 1}",
            "value": value,
        }

    combos: list[dict] = []
    seen_ids: set[int] = set()
    for idx, row in enumerate(read_csv_rows(data_path)):
        c = parse_combo_row(idx, row)
        if c is not None:
            combos.append(c)
            seen_ids.add(idx)

    if jp_raw is not None and (jp_raw / "DataLocal" / "NyancomboData.csv").exists():
        for idx, row in enumerate(read_csv_rows(jp_raw / "DataLocal" / "NyancomboData.csv")):
            if idx in seen_ids:
                continue
            c = parse_combo_row(idx, row, prefer_jp_name=True)
            if c is not None:
                combos.append(c)
                seen_ids.add(idx)

    return combos


def build_bgs(raw: Path, jp_raw: Path | None = None) -> list[dict]:
    def parse_bg_csv(path: Path) -> list[dict]:
        if not path.exists():
            return []
        res: list[dict] = []
        for row in read_csv_rows(path)[1:]:
            if not row:
                continue
            bg_id = cell_int(row[0])
            if bg_id is None:
                continue
            vals = [cell_int(c) or 0 for c in row[:13]]
            while len(vals) < 13:
                vals.append(0)
            img_id_cell = cell_int(row[15]) if len(row) > 15 else None
            img_id = img_id_cell if (img_id_cell is not None and img_id_cell >= 0) else bg_id
            entry: dict[str, Any] = {
                "id": bg_id,
                "skyTop": [vals[1], vals[2], vals[3]],
                "skyBottom": [vals[4], vals[5], vals[6]],
                "groundTop": [vals[7], vals[8], vals[9]],
                "groundBottom": [vals[10], vals[11], vals[12]],
            }
            if img_id != bg_id:
                entry["imageId"] = img_id
            res.append(entry)
        return res

    out = parse_bg_csv(raw / "DataLocal" / "bg.csv")
    seen = {b["id"] for b in out}
    if jp_raw is not None:
        for b in parse_bg_csv(jp_raw / "DataLocal" / "bg.csv"):
            if b["id"] not in seen:
                out.append(b)
                seen.add(b["id"])
    return out


def build_charagroups(raw: Path) -> dict[str, dict]:
    """Parse DataLocal/Charagroup.csv + resLocal/localizable.tsv for Stage_option group restrictions."""
    cg_path = raw / "DataLocal" / "Charagroup.csv"
    loc_path = raw / "resLocal" / "localizable.tsv"
    loc_map: dict[str, str] = {}
    if loc_path.exists():
        for line in loc_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            parts = line.split("\t", 1)
            if len(parts) == 2 and parts[0].strip():
                loc_map[parts[0].strip()] = parts[1].strip()
    out: dict[str, dict] = {}
    if not cg_path.exists():
        return out
    for row in read_csv_rows(cg_path):
        if not row or str(row[0]).strip().startswith("//"):
            continue
        gid = cell_int(row[0])
        if gid is None or gid <= 0 or len(row) < 4:
            continue
        text_id = row[1].strip()
        group_type = cell_int(row[2])
        if group_type is None:
            group_type = 0
        asset_ids = [int(v) for v in (cell_int(c) for c in row[3:]) if v is not None and v >= 0]
        label = loc_map.get(text_id, "") or f"角色群組 #{gid}"
        out[str(gid)] = {
            "id": gid,
            "textId": text_id,
            "name": label,
            "groupType": group_type,  # 0=allow-only (whitelist), 2=deny (blacklist), 3=combo group
            "assetIds": asset_ids,
        }
    return out


def parse_stage_wave_row(row: list[str], allow_col10_atk: bool = True) -> dict | None:
    """Parse one PONOS stage CSV enemy wave row (cols 0..13), including separate ATK mag & killCount."""
    if not row:
        return None
    t_unit_row = cell_int(row[0]) or 0
    if t_unit_row < 2:
        return None
    raw_nums = [cell_int(c) for c in row]
    non_empty_len = max((i + 1 for i, v in enumerate(raw_nums) if v is not None), default=0)
    vals = [v or 0 for v in raw_nums]
    while len(vals) < 14:
        vals.append(0)
    hp_mag = vals[9] if vals[9] > 0 else 100
    atk_mag = hp_mag
    if vals[11] > 0:
        atk_mag = vals[11]
    elif allow_col10_atk and non_empty_len == 11 and vals[10] > 0:
        atk_mag = vals[10]
    wave: dict[str, Any] = {
        "enemyId": t_unit_row - 2,
        "tUnitRow": t_unit_row,
        "count": vals[1],
        "startFrame": vals[2] * 2,
        "minRespawn": vals[3] * 2,
        "maxRespawn": vals[4] * 2,
        "baseHpPercent": vals[5],
        "zMin": vals[6],
        "zMax": vals[7],
        "bossType": vals[8],
        "magnification": hp_mag,
    }
    if atk_mag != hp_mag:
        wave["atkMagnification"] = atk_mag
    if vals[13] > 0:
        wave["killCount"] = vals[13]
    return wave


def load_stage_options(raw: Path, jp_raw: Path | None = None) -> dict[tuple[int, int, int], dict]:
    """Parse DataLocal/Stage_option.csv -> {(mapId, star0based, stageId): restrictionDict}."""
    out: dict[tuple[int, int, int], dict] = {}
    sources = ([jp_raw / "DataLocal" / "Stage_option.csv"] if jp_raw is not None else []) + [
        raw / "DataLocal" / "Stage_option.csv"
    ]
    for opt_path in sources:
        if not opt_path.exists():
            continue
        for row in read_csv_rows(opt_path):
            if not row or str(row[0]).strip().startswith("//"):
                continue
            vals = [cell_int(c) for c in row]
            if len(vals) < 8 or vals[0] is None or vals[1] is None or vals[2] is None:
                continue
            mid, star, sid = vals[0], vals[1], vals[2]
            rarity_mask = vals[3] or 0
            max_deploy = vals[4] or 0
            only_row1 = (vals[5] or 0) == 1
            min_cost = vals[6] or 0
            max_cost = vals[7] or 0
            group_id = vals[8] if len(vals) > 8 and vals[8] is not None else 0
            if any([rarity_mask, max_deploy, only_row1, min_cost, max_cost, group_id]):
                out[(mid, star, sid)] = {
                    "rarityMask": rarity_mask,
                    "maxDeploy": max_deploy,
                    "onlyRow1": only_row1,
                    "minCost": min_cost,
                    "maxCost": max_cost,
                    "groupId": group_id,
                }
    return out


def build_event_stages(raw: Path) -> list[dict]:
    """Export official Crazed 9, Manic 9, and XP 4 event stages with authentic drop unlocks."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    sn_rs: list[list[str]] = []
    sn_path = res_dir / "StageName_RS_tw.csv"
    if sn_path.exists():
        for line in sn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            sn_rs.append([x.strip() for x in line.split("|") if x.strip() and x.strip() != "＠"])

    crazed_names = [
        ("狂亂貓降臨", 91),
        ("狂亂坦克貓降臨", 92),
        ("狂亂戰鬥貓降臨", 93),
        ("狂亂噁心貓降臨", 94),
        ("狂亂牛貓降臨", 95),
        ("狂亂鳥貓降臨", 96),
        ("狂亂魚貓降臨", 97),
        ("狂亂蜥蜴貓降臨", 98),
        ("狂亂巨神貓降臨", 99),
    ]
    manic_names = [
        ("大狂亂貓降臨", 91),
        ("大狂亂坦克貓降臨", 92),
        ("大狂亂戰鬥貓降臨", 93),
        ("大狂亂噁心貓降臨", 94),
        ("大狂亂牛貓降臨", 95),
        ("大狂亂鳥貓降臨", 96),
        ("大狂亂魚貓降臨", 97),
        ("大狂亂蜥蜴貓降臨", 98),
        ("大狂亂巨神貓降臨", 99),
    ]
    xp_specs = [
        (28, 5, "游擊經驗值（超級難）", "超級難", 120000),
        (59, 0, "超游擊經驗值（上等好味）", "超級難", 280000),
        (124, 0, "極游擊經驗值（終極美味）", "極難", 520000),
        (155, 0, "超極游擊經驗值（超極難）", "超極難", 950000),
    ]

    specs: list[dict] = []
    for i, (title, aid) in enumerate(crazed_names):
        specs.append({
            "rs": 17 + i, "sub": 0, "category": "crazed", "title": title,
            "difficulty": "極難", "unlockUnitAssetId": aid, "bonusXp": 35000, "color": "#ef4444",
        })
    for i, (title, aid) in enumerate(manic_names):
        specs.append({
            "rs": 102 + i, "sub": 0, "category": "manic", "title": title,
            "difficulty": "超極難", "unlockTrueFormAssetId": aid, "bonusXp": 65000, "color": "#a855f7",
        })
    for rs, sub, title, diff, bonus_xp in xp_specs:
        specs.append({
            "rs": rs, "sub": sub, "category": "xp", "title": title,
            "difficulty": diff, "bonusXp": bonus_xp, "color": "#22c55e",
        })

    out: list[dict] = []
    for idx, sp in enumerate(specs):
        rs = sp["rs"]
        sub = sp["sub"]
        csv_path = data_dir / f"stageRS{rs:03d}_{sub:02d}.csv"
        if not csv_path.exists():
            continue
        rows = read_csv_rows(csv_path)
        if len(rows) < 2:
            continue
        meta = [cell_int(c) or 0 for c in rows[0]]
        hdr = [cell_int(c) or 0 for c in rows[1]]
        while len(hdr) < 9:
            hdr.append(0)

        msd_path = data_dir / f"MapStageDataS_{rs:03d}.csv"
        msd_rows = read_csv_rows(msd_path) if msd_path.exists() else []
        energy, bgm_id, boss_hp, boss_bgm = 200, 4, 99, 4
        if sub + 2 < len(msd_rows):
            nrow = [cell_int(c) or 0 for c in msd_rows[sub + 2]]
            if len(nrow) >= 5:
                energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]

        waves: list[dict] = []
        for row in rows[2:]:
            w = parse_stage_wave_row(row)
            if w is not None:
                waves.append(w)
        sub_name = sn_rs[rs][sub] if rs < len(sn_rs) and sub < len(sn_rs[rs]) else ""
        ev_obj: dict[str, Any] = {
            "id": idx,
            "code": f"ev-{sp['category']}-{rs}-{sub}",
            "category": sp["category"],
            "name": sp["title"],
            "stageSubtitle": sub_name,
            "difficulty": sp["difficulty"],
            "color": sp["color"],
            "bonusXp": sp["bonusXp"],
            "energy": energy or 200,
            "width": hdr[0] or 4800,
            "baseHp": hdr[1] or 200000,
            "minSpawnInterval": hdr[2],
            "maxSpawnInterval": hdr[3],
            "bgId": hdr[4],
            "maxEnemies": hdr[5] or 10,
            "castleId": meta[0] if meta else hdr[6],
            "bgmId": bgm_id,
            "bossBgmHpPercent": boss_hp,
            "bossBgmId": boss_bgm,
            "waves": waves,
        }
        if len(meta) > 1 and meta[1] == 1:
            ev_obj["noContinues"] = True
        if "unlockUnitAssetId" in sp:
            ev_obj["unlockUnitAssetId"] = sp["unlockUnitAssetId"]
        if "unlockTrueFormAssetId" in sp:
            ev_obj["unlockTrueFormAssetId"] = sp["unlockTrueFormAssetId"]
        out.append(ev_obj)
    # Behemoth Culling (獸石狩獵): Gapra Forest (RQ000), Ashvini Desert (RQ001), Jinfore Volcano (RQ002), Rainbow Stone (RS326)
    sn_rq: list[list[str]] = []
    rq_sn_path = res_dir / "StageName_RQ_tw.csv"
    if rq_sn_path.exists():
        for line in rq_sn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            sn_rq.append([x.strip() for x in line.split("|") if x.strip() and x.strip() != "＠"])

    behemoth_specs = [
        ("RQ", 0, 0, "加普拉密林・淺層", "上級", "#22c55e", 45000, [167, 168], [179, 180]),
        ("RQ", 0, 9, "加普拉密林・中層", "極難", "#16a34a", 75000, [167, 168], [179, 180]),
        ("RQ", 0, 19, "加普拉密林・最深部", "超極難", "#15803d", 120000, [167, 168, 179, 180], [179, 180, 184]),
        ("RQ", 1, 0, "阿什維尼沙漠・淺層", "上級", "#eab308", 45000, [169, 170], [181, 182]),
        ("RQ", 1, 9, "阿什維尼沙漠・中層", "極難", "#ca8a04", 75000, [169, 170], [181, 182]),
        ("RQ", 1, 19, "阿什維尼沙漠・最深部", "超極難", "#a16207", 120000, [169, 170, 181, 182], [181, 182, 184]),
        ("RQ", 2, 0, "金佛雷火山・淺層", "極難", "#f97316", 60000, [171, 168, 167], [183, 180]),
        ("RQ", 2, 9, "金佛雷火山・中層", "超極難", "#ea580c", 95000, [171, 169, 170], [183, 181, 182]),
        ("RQ", 2, 19, "金佛雷火山・最深部", "超極難", "#c2410c", 150000, [171, 183, 179, 180], [183, 184]),
        ("RS", 326, 0, "進化的彩虹獸石", "超極難", "#ec4899", 180000, [184, 179, 180, 181, 182, 183], [184]),
    ]
    for kind, map_num, sub, title, diff, color, bonus_xp, pool, rare_pool in behemoth_specs:
        csv_path = data_dir / f"stage{kind}{map_num:03d}_{sub:02d}.csv"
        if not csv_path.exists():
            continue
        rows = read_csv_rows(csv_path)
        if len(rows) < 2:
            continue
        meta = [cell_int(c) or 0 for c in rows[0]]
        hdr = [cell_int(c) or 0 for c in rows[1]]
        while len(hdr) < 9:
            hdr.append(0)
        msd_prefix = "MapStageDataQ" if kind == "RQ" else "MapStageDataS"
        msd_path = data_dir / f"{msd_prefix}_{map_num:03d}.csv"
        msd_rows = read_csv_rows(msd_path) if msd_path.exists() else []
        energy, bgm_id, boss_hp, boss_bgm = 150, 4, 99, 4
        if sub + 2 < len(msd_rows):
            nrow = [cell_int(c) or 0 for c in msd_rows[sub + 2]]
            if len(nrow) >= 5:
                energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
        waves: list[dict] = []
        for row in rows[2:]:
            w = parse_stage_wave_row(row)
            if w is not None:
                waves.append(w)
        sub_name = (
            sn_rq[map_num][sub]
            if kind == "RQ" and map_num < len(sn_rq) and sub < len(sn_rq[map_num])
            else sn_rs[map_num][sub]
            if kind == "RS" and map_num < len(sn_rs) and sub < len(sn_rs[map_num])
            else ""
        )
        bh_obj: dict[str, Any] = {
            "id": len(out),
            "code": f"ev-behemoth-{kind.lower()}{map_num}-{sub}",
            "category": "behemoth",
            "name": title,
            "stageSubtitle": sub_name,
            "difficulty": diff,
            "color": color,
            "bonusXp": bonus_xp,
            "dropItemPool": pool,
            "rareDropItemPool": rare_pool,
            "energy": energy or 150,
            "width": hdr[0] or 4800,
            "baseHp": hdr[1] or 300000,
            "minSpawnInterval": hdr[2],
            "maxSpawnInterval": hdr[3],
            "bgId": hdr[4],
            "maxEnemies": hdr[5] or 10,
            "castleId": meta[0] if meta else hdr[6],
            "bgmId": bgm_id,
            "bossBgmHpPercent": boss_hp,
            "bossBgmId": boss_bgm,
            "waves": waves,
        }
        if len(meta) > 1 and meta[1] == 1:
            bh_obj["noContinues"] = True
        out.append(bh_obj)
    return out


def load_drop_chara_map(raw: Path, jp_raw: Path | None = None) -> dict[int, int]:
    """Load DataLocal/drop_chara.csv mapping stageDropCharaID (>=1000) -> unit assetId (charaID)."""
    out: dict[int, int] = {}
    sources = ([jp_raw / "DataLocal" / "drop_chara.csv"] if jp_raw is not None else []) + [
        raw / "DataLocal" / "drop_chara.csv"
    ]
    for dc_path in sources:
        if not dc_path.exists():
            continue
        for row in read_csv_rows(dc_path)[1:]:
            if len(row) < 3:
                continue
            drop_id = cell_int(row[0])
            chara_id = cell_int(row[2])
            if drop_id is not None and drop_id >= 0 and chara_id is not None and chara_id >= 0:
                out[drop_id] = chara_id
    return out


def extract_msd_drop(
    nrow: list[int],
    drop_chara_map: dict[int, int],
    valid_item_ids: set[int],
) -> dict[str, int]:
    """Extract authentic character/item/XP drop fields from a MapStageData*.csv stage row."""
    res: dict[str, int] = {}
    if len(nrow) < 8:
        return res
    # Scan primary tuple (5,6,7) and secondary tuples (8,9,10), (11,12,13) if present
    for base in (5, 8, 11, 14):
        if base + 2 >= len(nrow):
            break
        chance = nrow[base]
        drop_id = nrow[base + 1]
        cnt = nrow[base + 2]
        if drop_id < 0 or chance <= 0:
            continue
        if drop_id in drop_chara_map and "dropUnitAssetId" not in res:
            res["dropUnitAssetId"] = drop_chara_map[drop_id]
            res["dropChance"] = min(100, chance)
        elif drop_id == 6 and cnt > 0 and "bonusXp" not in res:
            res["bonusXp"] = cnt
        elif drop_id in valid_item_ids and "dropItemId" not in res:
            res["dropItemId"] = drop_id
            res["dropItemCount"] = max(1, cnt)
            if "dropChance" not in res:
                res["dropChance"] = min(100, chance)
    return res


def parse_two_header_stage_csv(csv_path: Path, default_width: int = 4400, default_base_hp: int = 80000) -> dict | None:
    """Parse PONOS 2-header-row stage CSV (stageRS/RA/RC/RCA/Z/RV/EX/RSR/L/RH/RB/RQ/RR/G/RPR/RM)."""
    rows = read_csv_rows(csv_path)
    if len(rows) < 2:
        return None
    meta = [cell_int(c) or 0 for c in rows[0]]
    hdr = [cell_int(c) or 0 for c in rows[1]]
    while len(hdr) < 9:
        hdr.append(0)
    is_score_stage = csv_path.name.startswith(("stageRR", "stageRT", "stageRPR"))
    waves: list[dict] = []
    for row in rows[2:]:
        w = parse_stage_wave_row(row, allow_col10_atk=not is_score_stage)
        if w is not None:
            waves.append(w)
    out: dict[str, Any] = {
        "width": hdr[0] or default_width,
        "baseHp": hdr[1] or default_base_hp,
        "minSpawnInterval": hdr[2],
        "maxSpawnInterval": hdr[3],
        "bgId": hdr[4],
        "maxEnemies": hdr[5] or 10,
        "castleId": meta[0] if meta else hdr[6],
        "waves": waves,
    }
    if len(meta) > 1 and meta[1] == 1:
        out["noContinues"] = True
    return out


def build_stages_tower(raw: Path) -> dict[str, Any]:
    """Export ALL 12 official TW 15.7.0 Towers (stageRV000..011, 260 floors total) with authentic rewards."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    map_names: dict[int, str] = {}
    mn_path = res_dir / "Map_Name.csv"
    if mn_path.exists():
        for line in mn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            parts = line.split("|")
            if len(parts) >= 2:
                mid = cell_int(parts[0])
                if mid is not None and 7000 <= mid <= 7020 and parts[1].strip():
                    map_names[mid] = parts[1].strip()

    rv_stage_names: list[list[str]] = []
    sn_path = res_dir / "StageName_RV_tw.csv"
    if sn_path.exists():
        for line in sn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            rv_stage_names.append([x.strip() for x in line.split("|") if x.strip() and x.strip() != "＠"])

    tower_specs = [
        ("heavenly", 0, "風雲貓咪塔", "#38bdf8", "第 30/40/50 樓解鎖塔神「貓咪仙人 / 神秘假面烏拉拉 / 達人烏嚕哩」"),
        ("infernal", 6, "異界貓咪塔", "#f97316", "需先制霸風雲貓咪塔 40 樓解鎖（第 30/40/50 樓解鎖塔神三階 + 暗黑貓眼石）"),
        ("golden", 10, "黃金貓咪塔", "#facc15", "50 層豪華限定高塔，大量貓罐頭、稀有券、貓眼石與暗黑貓眼石"),
        ("citadel_red", 1, "喵別塔【紅】", "#ef4444", "10 層紅色敵人特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("citadel_black", 2, "喵別塔【黑】", "#94a3b8", "10 層黑色敵人特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("citadel_angel", 3, "喵別塔【天】", "#fde047", "10 層天使敵人特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("citadel_alien", 4, "喵別塔【異】", "#22d3ee", "10 層異星戰士特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("citadel_zombie", 5, "喵別塔【死】", "#c084fc", "10 層不死生物特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("citadel_traitless", 7, "喵別塔【無】", "#e2e8f0", "10 層無屬性敵人特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("citadel_aku", 8, "喵別塔【惡】", "#818cf8", "10 層惡魔敵人特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("citadel_relic", 9, "喵別塔【古】", "#84cc16", "10 層古代種敵人特化試煉塔，頂層贈稀有券與暗黑貓眼石"),
        ("special_11", 11, "魅惑墮天樓", "#ec4899", "30 層特別連戰高塔，每 10 層豐厚稀有券與暗黑貓眼石獎勵"),
    ]

    all_towers: list[dict] = []
    by_key: dict[str, list[dict]] = {}

    for key, rv_num, fallback_label, color, hint in tower_specs:
        tower_label = map_names.get(7000 + rv_num, fallback_label)
        msd_path = data_dir / f"MapStageDataV_{rv_num:03d}.csv"
        msd_rows = read_csv_rows(msd_path) if msd_path.exists() else []
        names_row = rv_stage_names[rv_num] if rv_num < len(rv_stage_names) else []
        csv_files = sorted(
            data_dir.glob(f"stageRV{rv_num:03d}_*.csv"),
            key=lambda p: int(p.stem.split("_")[1]) if p.stem.split("_")[1].isdigit() else 999,
        )
        floors: list[dict] = []
        total_f = len(csv_files)
        for csv_path in csv_files:
            f_idx = int(csv_path.stem.split("_")[1])
            parsed = parse_two_header_stage_csv(csv_path, default_width=4800, default_base_hp=100000)
            if not parsed:
                continue

            energy, bgm_id, boss_hp, boss_bgm = 50 + f_idx * 4, 3, 99, 4
            if f_idx + 2 < len(msd_rows):
                nrow = [cell_int(c) or 0 for c in msd_rows[f_idx + 2]]
                if len(nrow) >= 5:
                    energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]

            floor_num = f_idx + 1
            reward: dict[str, Any] = {}
            if key in ("heavenly", "infernal") and floor_num == 30:
                reward = (
                    {"label": "解鎖：貓咪仙人", "unlockUnitAssetId": 352, "rareTickets": 1}
                    if key == "heavenly"
                    else {"label": "解鎖三階：假面的貓咪仙人 + 暗黑貓眼石×1", "unlockTrueFormAssetId": 352, "itemId": 58, "itemCount": 1}
                )
            elif key in ("heavenly", "infernal") and floor_num == 40:
                reward = (
                    {"label": "解鎖：神秘假面烏拉拉", "unlockUnitAssetId": 383, "rareTickets": 2}
                    if key == "heavenly"
                    else {"label": "解鎖三階：貓神面烏拉拉 + 暗黑貓眼石×2", "unlockTrueFormAssetId": 383, "itemId": 58, "itemCount": 2}
                )
            elif key in ("heavenly", "infernal") and floor_num == 50:
                reward = (
                    {"label": "解鎖：達人烏嚕哩 + 暗黑貓眼石×2", "unlockUnitAssetId": 554, "itemId": 58, "itemCount": 2, "rareTickets": 3}
                    if key == "heavenly"
                    else {"label": "解鎖三階：貓咪神面烏嚕哩 + 暗黑貓眼石×3", "unlockTrueFormAssetId": 554, "itemId": 58, "itemCount": 3, "rareTickets": 3}
                )
            elif floor_num in (45, 48, 49) and key == "infernal":
                reward = {"label": "暗黑貓眼石 ×2", "itemId": 58, "itemCount": 2}
            elif floor_num == total_f and total_f <= 30:
                reward = {"label": "稀有轉蛋券 ×2 + 暗黑貓眼石 ×1 + 貓罐頭 +30", "rareTickets": 2, "itemId": 58, "itemCount": 1, "catfood": 30}
            elif floor_num == 50 and key == "golden":
                reward = {"label": "稀有轉蛋券 ×3 + 暗黑貓眼石 ×2 + 貓罐頭 +100", "rareTickets": 3, "itemId": 58, "itemCount": 2, "catfood": 100}
            elif floor_num % 10 == 0:
                reward = {"label": "稀有轉蛋券 ×2 + 貓罐頭 +30", "rareTickets": 2, "catfood": 30}
            elif floor_num % 5 == 0:
                eye_id = 50 + ((floor_num // 5) % 4)
                reward = {"label": "貓眼石 ×3 + 首領旗 ×1", "itemId": eye_id, "itemCount": 3, "leadership": 1}
            elif floor_num % 3 == 0:
                bi = floor_num % 6
                reward = {"label": "戰鬥道具 ×3", "itemId": bi, "itemCount": 3}
            else:
                xp_amt = (15000 if key == "heavenly" else 35000) + floor_num * 3500
                reward = {"label": f"XP +{xp_amt:,}", "xp": xp_amt}

            st_label = names_row[f_idx] if f_idx < len(names_row) else f"{floor_num}樓"
            fl_obj: dict[str, Any] = {
                "id": f_idx,
                "floor": floor_num,
                "tower": key,
                "code": f"tower-{key}-{floor_num:02d}",
                "name": f"{tower_label} {st_label}",
                "reward": reward,
                "energy": energy or 60,
                "width": parsed["width"],
                "baseHp": parsed["baseHp"],
                "minSpawnInterval": parsed["minSpawnInterval"],
                "maxSpawnInterval": parsed["maxSpawnInterval"],
                "bgId": parsed["bgId"],
                "maxEnemies": parsed["maxEnemies"],
                "castleId": parsed["castleId"],
                "bgmId": bgm_id,
                "bossBgmHpPercent": boss_hp,
                "bossBgmId": boss_bgm,
                "waves": parsed["waves"],
            }
            if parsed.get("noContinues"):
                fl_obj["noContinues"] = True
            floors.append(fl_obj)
        by_key[key] = floors
        all_towers.append(
            {
                "id": rv_num,
                "key": key,
                "mapId": 7000 + rv_num,
                "name": tower_label,
                "color": color,
                "unlockHint": hint,
                "floors": floors,
            }
        )
    return {
        "heavenly": by_key.get("heavenly", []),
        "infernal": by_key.get("infernal", []),
        "towers": all_towers,
    }


def build_stages_dojo(raw: Path) -> list[dict]:
    """Export official Catclaw Dojo (貓咪道場) timed score-attack stages."""
    data_dir = raw / "DataLocal"

    specs = [
        ("stageRT000_00.csv", "dojo-hall-1", "貓咪修行・初段（3 分鐘）", "標準木樁連戰，擊殺敵軍與敲打道場城累積積分", 180, 0, "#38bdf8"),
        ("stageRT001_00.csv", "dojo-hall-2", "貓咪修行・達人（5 分鐘）", "進階高倍率連戰，衝擊 100,000 分以上段位", 300, 0, "#f59e0b"),
        ("stageRS099_02.csv", "dojo-red", "紅色連戰道場（3 分鐘）", "紅色敵人密集湧現，測試對紅特攻隊伍輸出", 180, 20, "#ef4444"),
        ("stageRS098_02.csv", "dojo-black", "黑色連戰道場（3 分鐘）", "黑色敵人猛攻考驗前線抗壓與爆發 DPS", 180, 20, "#a855f7"),
        ("stageRS100_02.csv", "dojo-alien", "異星連戰道場（3 分鐘）", "異星敵軍波次衝擊，測試破盾與控場效率", 180, 20, "#06b6d4"),
        ("stageRS162_00.csv", "dojo-elder", "古代究極道場（5 分鐘）", "高強度古代種與詛咒混編，終極練度試煉", 300, 30, "#84cc16"),
    ]

    out: list[dict] = []
    for idx, (fname, code, name, desc, time_sec, energy, color) in enumerate(specs):
        csv_path = data_dir / fname
        if not csv_path.exists():
            continue
        rows = read_csv_rows(csv_path)
        if len(rows) < 2:
            continue
        meta = [cell_int(c) or 0 for c in rows[0]]
        hdr = [cell_int(c) or 0 for c in rows[1]]
        while len(hdr) < 9:
            hdr.append(0)
        raw_base_hp = hdr[1] or 9999999
        dojo_base_hp = max(raw_base_hp, 2000000)

        waves: list[dict] = []
        for w_idx, row in enumerate(rows[2:]):
            if not row:
                continue
            t_unit_row = cell_int(row[0]) or 0
            if t_unit_row < 2:
                continue
            vals = [cell_int(c) or 0 for c in row]
            while len(vals) < 10:
                vals.append(0)
            # Normalize Dojo raw HP thresholds (>100) into percentage so timed waves flow naturally
            bhp = vals[5]
            if bhp > 100 or bhp <= 0:
                bhp = 100
            start_f = vals[2] * 2
            if start_f <= 2 and w_idx > 0:
                start_f = w_idx * 150
            waves.append(
                {
                    "enemyId": t_unit_row - 2,
                    "tUnitRow": t_unit_row,
                    "count": 0 if fname.startswith("stageRT") and w_idx > 0 else vals[1],
                    "startFrame": start_f,
                    "minRespawn": max(45, vals[3] * 2),
                    "maxRespawn": max(60, vals[4] * 2),
                    "baseHpPercent": bhp,
                    "zMin": vals[6],
                    "zMax": vals[7],
                    "bossType": vals[8],
                    "magnification": min(600, vals[9]) if vals[9] > 0 else 100,
                }
            )
        out.append(
            {
                "id": idx,
                "code": code,
                "name": name,
                "description": desc,
                "timeLimitSeconds": time_sec,
                "color": color,
                "energy": energy,
                "width": hdr[0] or 4200,
                "baseHp": dojo_base_hp,
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5] or 12,
                "castleId": meta[0] if meta else hdr[6],
                "bgmId": 4,
                "bossBgmHpPercent": 0,
                "bossBgmId": 4,
                "waves": waves,
            }
        )
    return out


def build_stages_sol(raw: Path) -> list[dict]:
    """Export all 49 classic Stories of Legend (傳奇關卡) sub-chapters (000..048) with 1★-4★ crown multipliers."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    map_names: dict[int, str] = {}
    mn_path = res_dir / "Map_Name.csv"
    if mn_path.exists():
        for line in mn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            parts = line.split("|")
            if len(parts) >= 2:
                mid = cell_int(parts[0])
                if mid is not None and parts[1].strip():
                    map_names[mid] = parts[1].strip()

    rn_stage_names: list[list[str]] = []
    sn_path = res_dir / "StageName_RN_tw.csv"
    if sn_path.exists():
        for line in sn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            rn_stage_names.append([x.strip() for x in line.split("|") if x.strip() and x.strip() != "＠"])

    crown_opts: dict[int, tuple[int, list[int]]] = {}
    mo_path = data_dir / "Map_option.csv"
    if mo_path.exists():
        for row in read_csv_rows(mo_path)[1:]:
            if len(row) < 7:
                continue
            sid = cell_int(row[0])
            if sid is None:
                continue
            max_stars = max(1, min(4, cell_int(row[1]) or 4))
            mults = [
                cell_int(row[3]) or 100,
                cell_int(row[4]) or 150,
                cell_int(row[5]) or 200,
                cell_int(row[6]) or 300,
            ]
            crown_opts[sid] = (max_stars, mults[:max_stars])

    stage_opts = load_stage_options(raw)
    drop_chara_map = load_drop_chara_map(raw)
    valid_item_ids = set(range(0, 6)) | set(range(30, 45)) | {50, 51, 52, 53, 54, 58} | set(range(85, 92)) | {105, 160, 161, 164, 167, 168, 169, 170, 171, 179, 180, 181, 182, 183, 184}
    subchapters: list[dict] = []

    for sub_idx in range(49):
        msd_path = data_dir / f"MapStageDataN_{sub_idx:03d}.csv"
        msd_rows = read_csv_rows(msd_path) if msd_path.exists() else []
        names_row = rn_stage_names[sub_idx] if sub_idx < len(rn_stage_names) else []
        max_crowns, crown_mults = crown_opts.get(sub_idx, (4, [100, 150, 200, 300]))
        four_star_rest = stage_opts.get((sub_idx, 3, -1)) or {
            "rarityMask": 6,
            "maxDeploy": 0,
            "onlyRow1": False,
            "minCost": 0,
            "maxCost": 0,
            "groupId": 0,
        }

        stages: list[dict] = []
        for st_idx in range(12):
            csv_path = data_dir / f"stageRN{sub_idx:03d}_{st_idx:02d}.csv"
            if not csv_path.exists():
                break
            rows = read_csv_rows(csv_path)
            if len(rows) < 2:
                continue
            meta = [cell_int(c) or 0 for c in rows[0]]
            hdr = [cell_int(c) or 0 for c in rows[1]]
            while len(hdr) < 9:
                hdr.append(0)

            energy, bgm_id, boss_hp, boss_bgm = 50, 3, 0, 4
            drop_info: dict[str, int] = {}
            if st_idx + 2 < len(msd_rows):
                nrow = [cell_int(c) or 0 for c in msd_rows[st_idx + 2]]
                if len(nrow) >= 5:
                    energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
                drop_info = extract_msd_drop(nrow, drop_chara_map, valid_item_ids)

            waves: list[dict] = []
            for row in rows[2:]:
                w = parse_stage_wave_row(row)
                if w is not None:
                    waves.append(w)
            st_name = names_row[st_idx] if st_idx < len(names_row) else f"第 {st_idx + 1} 關"
            st_obj: dict[str, Any] = {
                "id": st_idx,
                "code": f"sol-{sub_idx:02d}-{st_idx:02d}",
                "name": st_name,
                "energy": energy,
                "width": hdr[0] or 4200,
                "baseHp": hdr[1] or 60000,
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5] or 10,
                "castleId": meta[0] if meta else hdr[6],
                "bgmId": bgm_id,
                "bossBgmHpPercent": boss_hp,
                "bossBgmId": boss_bgm,
                "waves": waves,
            }
            if len(meta) > 1 and meta[1] == 1:
                st_obj["noContinues"] = True
            st_obj.update(drop_info)
            stages.append(st_obj)
        if stages:
            subchapters.append(
                {
                    "id": sub_idx,
                    "code": f"sol-{sub_idx:02d}",
                    "name": map_names.get(sub_idx, f"傳奇關卡 #{sub_idx + 1}"),
                    "maxCrowns": max_crowns,
                    "crownMults": crown_mults,
                    "fourStarRestriction": four_star_rest,
                    "stages": stages,
                }
            )
    return subchapters


def build_stages_ul(raw: Path) -> list[dict]:
    """Export all 49 official Uncanny Legends (真・傳奇關卡) sub-chapters (000..048) with 1★-4★ crown multipliers."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    map_names: dict[int, str] = {}
    mn_path = res_dir / "Map_Name.csv"
    if mn_path.exists():
        for line in mn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            parts = line.split("|")
            if len(parts) >= 2:
                mid = cell_int(parts[0])
                if mid is not None and 13000 <= mid < 13100 and parts[1].strip():
                    map_names[mid - 13000] = parts[1].strip()

    rna_stage_names: list[list[str]] = []
    sn_path = res_dir / "StageName_RNA_tw.csv"
    if sn_path.exists():
        for line in sn_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            rna_stage_names.append([x.strip() for x in line.split("|") if x.strip() and x.strip() != "＠"])

    crown_opts: dict[int, tuple[int, list[int]]] = {}
    mo_path = data_dir / "Map_option.csv"
    if mo_path.exists():
        for row in read_csv_rows(mo_path)[1:]:
            if len(row) < 7:
                continue
            sid = cell_int(row[0])
            if sid is None or not (13000 <= sid < 13100):
                continue
            max_stars = max(1, min(4, cell_int(row[1]) or 4))
            mults = [
                cell_int(row[3]) or 100,
                cell_int(row[4]) or 150,
                cell_int(row[5]) or 200,
                cell_int(row[6]) or 100,
            ]
            crown_opts[sid - 13000] = (max_stars, mults[:max_stars])

    stage_opts = load_stage_options(raw)
    drop_chara_map = load_drop_chara_map(raw)
    valid_item_ids = set(range(0, 6)) | set(range(30, 45)) | {50, 51, 52, 53, 54, 58} | set(range(85, 92)) | {105, 160, 161, 164, 167, 168, 169, 170, 171, 179, 180, 181, 182, 183, 184}
    subchapters: list[dict] = []

    for sub_idx in range(49):
        msd_path = data_dir / f"MapStageDataNA_{sub_idx:03d}.csv"
        msd_rows = read_csv_rows(msd_path) if msd_path.exists() else []
        names_row = rna_stage_names[sub_idx] if sub_idx < len(rna_stage_names) else []
        max_crowns, crown_mults = crown_opts.get(sub_idx, (4, [100, 150, 200, 100]))
        four_star_rest = stage_opts.get((13000 + sub_idx, 3, -1)) or {
            "rarityMask": 6,
            "maxDeploy": 0,
            "onlyRow1": False,
            "minCost": 0,
            "maxCost": 0,
            "groupId": 0,
        }

        stages: list[dict] = []
        for st_idx in range(12):
            csv_path = data_dir / f"stageRNA{sub_idx:03d}_{st_idx:02d}.csv"
            if not csv_path.exists():
                break
            rows = read_csv_rows(csv_path)
            if len(rows) < 2:
                continue
            meta = [cell_int(c) or 0 for c in rows[0]]
            hdr = [cell_int(c) or 0 for c in rows[1]]
            while len(hdr) < 9:
                hdr.append(0)

            energy, bgm_id, boss_hp, boss_bgm = 100, 3, 0, 4
            drop_info: dict[str, int] = {}
            if st_idx + 2 < len(msd_rows):
                nrow = [cell_int(c) or 0 for c in msd_rows[st_idx + 2]]
                if len(nrow) >= 5:
                    energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
                drop_info = extract_msd_drop(nrow, drop_chara_map, valid_item_ids)

            waves: list[dict] = []
            for row in rows[2:]:
                w = parse_stage_wave_row(row)
                if w is not None:
                    waves.append(w)
            st_name = names_row[st_idx] if st_idx < len(names_row) else f"真傳奇 第 {st_idx + 1} 關"
            st_obj: dict[str, Any] = {
                "id": st_idx,
                "code": f"ul-{sub_idx:02d}-{st_idx:02d}",
                "name": st_name,
                "energy": energy,
                "width": hdr[0] or 4800,
                "baseHp": hdr[1] or 200000,
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5] or 10,
                "castleId": meta[0] if meta else hdr[6],
                "bgmId": bgm_id,
                "bossBgmHpPercent": boss_hp,
                "bossBgmId": boss_bgm,
                "waves": waves,
            }
            if len(meta) > 1 and meta[1] == 1:
                st_obj["noContinues"] = True
            st_obj.update(drop_info)
            stages.append(st_obj)
        if stages:
            subchapters.append(
                {
                    "id": sub_idx,
                    "code": f"ul-{sub_idx:02d}",
                    "name": map_names.get(sub_idx, f"真傳奇 #{sub_idx + 1}"),
                    "maxCrowns": max_crowns,
                    "crownMults": crown_mults,
                    "fourStarRestriction": four_star_rest,
                    "stages": stages,
                }
            )
    return subchapters


def build_stages_aku(raw: Path) -> list[dict]:
    """Export all 49 official Aku Realms (魔界篇) stages (stageDM000_00..48.csv)."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    names: list[str] = []
    sn_path = res_dir / "StageName_DM_tw.csv"
    if sn_path.exists():
        raw_txt = sn_path.read_text(encoding="utf-8-sig", errors="replace").replace("\r", "").replace("\n", "")
        names = [x.strip() for x in raw_txt.split("|") if x.strip() and x.strip() != "＠"]

    msd_path = data_dir / "MapStageDataDM_000.csv"
    msd_rows = read_csv_rows(msd_path) if msd_path.exists() else []

    out: list[dict] = []
    for s_idx in range(49):
        csv_path = data_dir / f"stageDM000_{s_idx:02d}.csv"
        if not csv_path.exists():
            continue
        rows = read_csv_rows(csv_path)
        if len(rows) < 2:
            continue
        meta = [cell_int(c) or 0 for c in rows[0]]
        hdr = [cell_int(c) or 0 for c in rows[1]]
        while len(hdr) < 9:
            hdr.append(0)

        energy, bgm_id, boss_hp, boss_bgm = 50 + s_idx * 3, 141, 100, 141
        if s_idx + 2 < len(msd_rows):
            nrow = [cell_int(c) or 0 for c in msd_rows[s_idx + 2]]
            if len(nrow) >= 5:
                energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]

        waves: list[dict] = []
        for row in rows[2:]:
            w = parse_stage_wave_row(row)
            if w is not None:
                waves.append(w)
        aku_obj: dict[str, Any] = {
            "id": s_idx,
            "code": f"aku-{s_idx:02d}",
            "name": names[s_idx] if s_idx < len(names) else f"魔界篇 第{s_idx + 1}關",
            "energy": energy or 60,
            "width": hdr[0] or 4200,
            "baseHp": hdr[1] or 100000,
            "minSpawnInterval": hdr[2],
            "maxSpawnInterval": hdr[3],
            "bgId": hdr[4],
            "maxEnemies": hdr[5] or 8,
            "castleId": meta[0] if meta else hdr[6],
            "bgmId": bgm_id,
            "bossBgmHpPercent": boss_hp,
            "bossBgmId": boss_bgm,
            "waves": waves,
        }
        if len(meta) > 1 and meta[1] == 1:
            aku_obj["noContinues"] = True
        out.append(aku_obj)
    return out


def build_stages_zl(raw: Path, jp_raw: Path | None = None) -> list[dict]:
    """Export all official Zero Legends (零・傳奇關卡) sub-chapters (TW 000..036 + JP 16.0.3 037+)."""
    data_dir = raw / "DataLocal"
    jp_data_dir = (jp_raw / "DataLocal") if jp_raw is not None else None

    all_map_names = load_merged_map_names(raw, jp_raw)
    map_names: dict[int, str] = {
        mid - 34000: nm for mid, nm in all_map_names.items() if 34000 <= mid < 34200
    }
    rnd_stage_names = load_merged_stage_names(raw, jp_raw, "StageName_RND_tw.csv")

    crown_opts: dict[int, tuple[int, list[int]]] = {}
    for mo_path in ([jp_data_dir / "Map_option.csv"] if jp_data_dir is not None else []) + [
        data_dir / "Map_option.csv"
    ]:
        if not mo_path.exists():
            continue
        for row in read_csv_rows(mo_path)[1:]:
            if len(row) < 7:
                continue
            sid = cell_int(row[0])
            if sid is None or not (34000 <= sid < 34200):
                continue
            max_stars = max(1, min(4, cell_int(row[1]) or 1))
            mults = [
                cell_int(row[3]) or 100,
                cell_int(row[4]) or 150,
                cell_int(row[5]) or 200,
                cell_int(row[6]) or 100,
            ]
            crown_opts[sid - 34000] = (max_stars, mults[:max_stars])

    stage_opts = load_stage_options(raw, jp_raw)
    drop_chara_map = load_drop_chara_map(raw, jp_raw)
    valid_item_ids = set(range(0, 6)) | set(range(30, 45)) | {50, 51, 52, 53, 54, 58} | set(range(85, 92)) | {105, 160, 161, 164, 167, 168, 169, 170, 171, 179, 180, 181, 182, 183, 184}
    subchapters: list[dict] = []

    def resolve_data_csv(filename: str) -> Path | None:
        tw_p = data_dir / filename
        if tw_p.exists():
            return tw_p
        if jp_data_dir is not None:
            jp_p = jp_data_dir / filename
            if jp_p.exists():
                return jp_p
        return None

    for sub_idx in range(60):
        first_csv = resolve_data_csv(f"stageRND{sub_idx:03d}_00.csv")
        if first_csv is None:
            continue
        msd_path = resolve_data_csv(f"MapStageDataND_{sub_idx:03d}.csv")
        msd_rows = read_csv_rows(msd_path) if msd_path is not None else []
        names_row = rnd_stage_names[sub_idx] if sub_idx < len(rnd_stage_names) else []
        max_crowns, crown_mults = crown_opts.get(sub_idx, (1, [100]))
        four_star_rest = stage_opts.get((34000 + sub_idx, 3, -1)) or {
            "rarityMask": 6,
            "maxDeploy": 0,
            "onlyRow1": False,
            "minCost": 0,
            "maxCost": 0,
            "groupId": 0,
        }

        stages: list[dict] = []
        for st_idx in range(12):
            csv_path = resolve_data_csv(f"stageRND{sub_idx:03d}_{st_idx:02d}.csv")
            if csv_path is None:
                break
            rows = read_csv_rows(csv_path)
            if len(rows) < 2:
                continue
            meta = [cell_int(c) or 0 for c in rows[0]]
            hdr = [cell_int(c) or 0 for c in rows[1]]
            while len(hdr) < 9:
                hdr.append(0)

            energy, bgm_id, boss_hp, boss_bgm = 150, 3, 0, 4
            drop_info: dict[str, int] = {}
            if st_idx + 2 < len(msd_rows):
                nrow = [cell_int(c) or 0 for c in msd_rows[st_idx + 2]]
                if len(nrow) >= 5:
                    energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
                drop_info = extract_msd_drop(nrow, drop_chara_map, valid_item_ids)

            waves: list[dict] = []
            for row in rows[2:]:
                w = parse_stage_wave_row(row)
                if w is not None:
                    waves.append(w)
            st_name = (
                names_row[st_idx]
                if st_idx < len(names_row) and names_row[st_idx]
                else f"零傳奇 第 {st_idx + 1} 關"
            )
            st_obj: dict[str, Any] = {
                "id": st_idx,
                "code": f"zl-{sub_idx:02d}-{st_idx:02d}",
                "name": st_name,
                "energy": energy,
                "width": hdr[0] or 5200,
                "baseHp": hdr[1] or 400000,
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5] or 10,
                "castleId": meta[0] if meta else hdr[6],
                "bgmId": bgm_id,
                "bossBgmHpPercent": boss_hp,
                "bossBgmId": boss_bgm,
                "waves": waves,
            }
            if len(meta) > 1 and meta[1] == 1:
                st_obj["noContinues"] = True
            st_obj.update(drop_info)
            stages.append(st_obj)
        if stages:
            subchapters.append(
                {
                    "id": sub_idx,
                    "code": f"zl-{sub_idx:02d}",
                    "name": map_names.get(sub_idx, f"零傳奇 #{sub_idx + 1}"),
                    "maxCrowns": max_crowns,
                    "crownMults": crown_mults,
                    "fourStarRestriction": four_star_rest,
                    "stages": stages,
                }
            )
    return subchapters


# mapCordData*_tw.csv stores 1/0.625 = 1.60x coordinates of the composited
# 3120x1650 world map; 0.625 maps them 1:1 onto public/data/world_map.json.
WORLD_MAP_CORD_SCALE = 0.625


WORLD_MAP_CANVAS_W = 3120
WORLD_MAP_CANVAS_H = 1650
WORLD_MAP_OCEAN_COLORS = {"eoc": "#dcdfd1", "itf": "#7ac5d8"}

# (atlas stem, imgcut index, (eoc_x, eoc_y), (itf_x, itf_y)) in draw order.
WORLD_MAP_TILES: list[tuple[str, int, tuple[int, int], tuple[int, int]]] = [
    ("img030", 0, (180, 152), (180, 152)),  # North America + Alaska + Hawaii + Greenland
    ("img019", 70, (1202, 152), (1202, 152)),  # East Greenland
    ("img019", 71, (745, 662), (745, 662)),  # South America
    ("img019", 68, (898, 1116), (898, 1116)),  # Patagonia / Tierra del Fuego
    ("img019", 72, (246, 1324), (1196, 1322)),  # Moon parchment (EoC / ItF pin)
    ("img018", 0, (1528, 174), (1528, 174)),  # Europe + Africa + Asia
    ("img018", 1, (2550, 196), (2550, 196)),  # Siberia
    ("img018", 14, (2995, 235), (2995, 235)),  # Chukotka
    ("img018", 2, (2550, 413), (2550, 413)),  # Korea + Japan
    ("img018", 3, (2550, 603), (2550, 603)),  # Taiwan + Philippines
    ("img018", 12, (1739, 819), (1739, 819)),  # South Africa
    ("img018", 11, (1978, 875), (1978, 875)),  # Madagascar
    ("img018", 13, (2308, 819), (2308, 819)),  # Java / Indonesia
    ("img018", 4, (2547, 819), (2547, 819)),  # Papua New Guinea / North AU
    ("img018", 6, (2550, 975), (2550, 975)),  # East Australia
    ("img018", 5, (2428, 925), (2428, 925)),  # West Australia
    ("img018", 7, (2428, 1081), (2428, 1081)),  # SW Australia coast
    ("img018", 9, (2648, 1125), (2648, 1125)),  # South AU
    ("img018", 10, (2665, 1125), (2665, 1125)),  # Tasmania
    ("img018", 8, (2742, 977), (2742, 977)),  # Coral Sea / Pacific
    ("img019", 66, (2796, 1038), (2796, 1038)),  # New Zealand
]


def build_world_map(raw: Path, assets: Path) -> dict:
    """Build the seamless 3-atlas EoC/ItF world map from pixel-verified jigsaw placements."""
    ui_dir = assets / "ui"
    ui_dir.mkdir(parents=True, exist_ok=True)

    atlas_meta: dict[str, dict] = {}
    for stem in ("img030", "img018", "img019"):
        for suffix in ("tw", "w"):
            image_name = f"{stem}_{suffix}.png"
            src_png = raw / "Server" / "ImageServer" / image_name
            if not src_png.exists():
                src_png = raw / "ImageLocal" / image_name
            dims = png_dimensions(src_png) if src_png.exists() else None
            dst_png = ui_dir / image_name
            if src_png.exists() and (not dst_png.exists() or dst_png.stat().st_size != src_png.stat().st_size):
                shutil.copy2(src_png, dst_png)
            fallback_h = 512 if stem == "img030" else 1024
            atlas_meta[f"{stem}_{suffix}"] = {
                "atlas": f"/assets/ui/{image_name}",
                "atlasW": dims[0] if dims else 1024,
                "atlasH": dims[1] if dims else fallback_h,
            }

    cut_cache: dict[tuple[str, str], list[dict]] = {}

    def cuts_for(stem: str, suffix: str) -> list[dict]:
        key = (stem, suffix)
        if key not in cut_cache:
            parsed = parse_imgcut(raw / "ImageDataLocal" / f"{stem}_{suffix}.imgcut", keep_all=True)
            cut_cache[key] = parsed[1] if parsed else []
        return cut_cache[key]

    world: dict[str, Any] = {}
    for saga, suffix in (("eoc", "tw"), ("itf", "w")):
        tiles: list[dict] = []
        for order, (stem, cut_idx, eoc_pos, itf_pos) in enumerate(WORLD_MAP_TILES):
            cuts = cuts_for(stem, suffix)
            if cut_idx >= len(cuts):
                raise ValueError(f"{stem}_{suffix}.imgcut missing cut {cut_idx}")
            cut = cuts[cut_idx]
            x, y = eoc_pos if saga == "eoc" else itf_pos
            meta = atlas_meta[f"{stem}_{suffix}"]
            tile = {
                "atlas": meta["atlas"],
                "atlasW": meta["atlasW"],
                "atlasH": meta["atlasH"],
                "cutX": cut["x"],
                "cutY": cut["y"],
                "cutW": cut["w"],
                "cutH": cut["h"],
                "x": x,
                "y": y,
            }
            if not (x >= 0 and y >= 0 and x + cut["w"] <= WORLD_MAP_CANVAS_W and y + cut["h"] <= WORLD_MAP_CANVAS_H):
                raise ValueError(f"world map tile {order} ({stem} cut {cut_idx}) out of bounds: {tile}")
            tiles.append(tile)
        world[saga] = {
            "canvas": {"width": WORLD_MAP_CANVAS_W, "height": WORLD_MAP_CANVAS_H},
            "oceanColor": WORLD_MAP_OCEAN_COLORS[saga],
            "tiles": tiles,
        }
    return world


def build_stages_eoc1(raw: Path) -> list[dict]:
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    # TW EoC Ch1 stage names: StageName0_tw.csv stores indices 0..45 reversed (45=台灣 .. 0=阿拉斯加), 46=夏威夷, 47=月球.
    stage_names: list[str] = []
    name_path = res_dir / "StageName0_tw.csv"
    if name_path.exists():
        for line in name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            stage_names.append(line.split("|")[0].strip())

    # stageNormal0.csv: first 2 rows are map headers; row 2 + stageIdx has [energy, xp, bgm1, bossBgmHp%, bgm2, ...]
    normal_rows = read_csv_rows(data_dir / "stageNormal0.csv") if (data_dir / "stageNormal0.csv").exists() else []

    # mapCordData0_tw.csv: 48 city coordinates in 1.60x world-map space (SCALE = 0.625).
    cord_rows = read_csv_rows(data_dir / "mapCordData0_tw.csv") if (data_dir / "mapCordData0_tw.csv").exists() else []

    stages: list[dict] = []
    for stage_idx in range(48):
        csv_path = data_dir / f"stage{stage_idx:02d}.csv"
        if not csv_path.exists():
            continue
        rows = read_csv_rows(csv_path)
        if not rows:
            continue

        hdr = [cell_int(c) or 0 for c in rows[0]]
        while len(hdr) < 9:
            hdr.append(0)

        if stage_idx <= 45 and (45 - stage_idx) < len(stage_names):
            name = stage_names[45 - stage_idx]
        elif stage_idx < len(stage_names):
            name = stage_names[stage_idx]
        else:
            name = f"世界篇 第{stage_idx + 1}关"

        energy = 0
        bgm_id = 3
        boss_bgm_hp_percent = 0
        boss_bgm_id = 4
        if stage_idx + 2 < len(normal_rows):
            nrow = [cell_int(c) or 0 for c in normal_rows[stage_idx + 2]]
            if len(nrow) >= 5:
                energy = nrow[0]
                bgm_id = nrow[2]
                boss_bgm_hp_percent = nrow[3]
                boss_bgm_id = nrow[4]

        waves: list[dict] = []
        for row in rows[1:]:
            w = parse_stage_wave_row(row)
            if w is not None:
                waves.append(w)

        tw_idx = (45 - stage_idx) if stage_idx <= 45 else stage_idx
        map_pos = {"x": 500, "y": 320, "w": 40, "h": 40}
        if 0 <= tw_idx < len(cord_rows):
            cv = [cell_int(c) or 0 for c in cord_rows[tw_idx][:4]]
            if len(cv) >= 4:
                # Convert 1.60x mapCord coordinates to the 3120x1650 composited world map.
                map_pos = {
                    "x": round((cv[0] + cv[2] * 0.5) * WORLD_MAP_CORD_SCALE, 1),
                    "y": round((cv[1] + cv[3] * 0.5) * WORLD_MAP_CORD_SCALE, 1),
                    "w": round(cv[2] * WORLD_MAP_CORD_SCALE, 1),
                    "h": round(cv[3] * WORLD_MAP_CORD_SCALE, 1),
                }

        stages.append(
            {
                "id": stage_idx,
                "code": f"eoc1-{stage_idx:02d}",
                "name": name,
                "twIndex": tw_idx,
                "mapPos": map_pos,
                "energy": energy,
                "width": hdr[0],
                "baseHp": hdr[1],
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5],
                "castleId": hdr[6],
                "bgmId": bgm_id,
                "bossBgmHpPercent": boss_bgm_hp_percent,
                "bossBgmId": boss_bgm_id,
                "waves": waves,
            }
        )
    return stages


# Native CotC (宇宙篇) background composition canvas, i.e. the coordinate space the
# 37 map parts and the 48 stage pins of MapData_space.mamodel live in.
COTC_CANVAS_W = 2860
COTC_CANVAS_H = 1960
COTC_ATLAS_NAMES = {18: "img018_space", 30: "img030_space"}


def build_cotc_map(raw: Path, assets: Path) -> dict:
    """Parse MapData_space.mamodel + img018/img030_space atlases into the real CotC map spec.

    Output: 37 drawable parts (atlas cut + pivot + scale + rotation) and the 48 official
    stage pins used for the Cosmos chapter stage positions.
    """
    ui_dir = assets / "ui"
    ui_dir.mkdir(parents=True, exist_ok=True)

    atlases: list[dict] = []
    atlas_cuts: dict[int, list[dict]] = {}
    for atlas_id, name in COTC_ATLAS_NAMES.items():
        src_png: Path | None = None
        for cand in (raw / "Server" / "ImageServer" / f"{name}.png", raw / "ImageLocal" / f"{name}.png"):
            if cand.exists():
                src_png = cand
                break
        dims = png_dimensions(src_png) if src_png else None
        if src_png is not None:
            dst_png = ui_dir / src_png.name
            if not dst_png.exists() or dst_png.stat().st_size != src_png.stat().st_size:
                shutil.copy2(src_png, dst_png)
        parsed = parse_imgcut(raw / "ImageDataLocal" / f"{name}.imgcut", keep_all=True)
        cuts = parsed[1] if parsed else []
        atlas_cuts[atlas_id] = cuts
        atlases.append(
            {
                "id": atlas_id,
                "image": f"/assets/ui/{name}.png",
                "imgcut": f"{name}.imgcut",
                "width": dims[0] if dims else 1024,
                "height": dims[1] if dims else 1024,
                "cuts": [{"x": c["x"], "y": c["y"], "w": c["w"], "h": c["h"]} for c in cuts],
            }
        )

    out: dict[str, Any] = {
        "canvas": {"width": COTC_CANVAS_W, "height": COTC_CANVAS_H},
        "rootPivot": {"x": 139, "y": 140},
        "scaleUnit": 1000,
        "angleUnit": 3600,
        "opacityUnit": 1000,
        "atlases": atlases,
        "parts": [],
        "stagePins": [],
    }

    model_path = raw / "ImageDataLocal" / "MapData_space.mamodel"
    if not model_path.exists():
        return out
    lines = model_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    if len(lines) < 4:
        return out
    try:
        part_count = int(lines[2].strip())
    except ValueError:
        return out

    def cols_of(line: str) -> list[str]:
        return [c.strip() for c in line.split(",")]

    root_cols = cols_of(lines[3]) if part_count > 0 else []
    root_pivot_x = int(root_cols[6]) if len(root_cols) > 7 and cell_int(root_cols[6]) is not None else 139
    root_pivot_y = int(root_cols[7]) if len(root_cols) > 7 and cell_int(root_cols[7]) is not None else 140
    out["rootPivot"] = {"x": root_pivot_x, "y": root_pivot_y}

    cut_cache: dict[int, dict] = {}
    parts: list[dict] = []
    for i in range(1, part_count):
        row_idx = 3 + i
        if row_idx >= len(lines):
            break
        c = cols_of(lines[row_idx])
        if len(c) < 12:
            continue
        nums = [cell_int(v) or 0 for v in c[:12]]
        atlas_id = nums[1]
        cut_idx = nums[2]
        atlas = next((a for a in atlases if a["id"] == atlas_id), None)
        cuts = atlas_cuts.get(atlas_id, [])
        if atlas is None or not (0 <= cut_idx < len(cuts)):
            continue
        cut = cuts[cut_idx]
        key = atlas_id * 1000 + cut_idx
        if key not in cut_cache:
            cut_cache[key] = cut
        parts.append(
            {
                "atlas": atlas["image"],
                "atlasId": atlas_id,
                "atlasW": atlas["width"],
                "atlasH": atlas["height"],
                "cutId": cut_idx,
                "cutX": cut["x"],
                "cutY": cut["y"],
                "cutW": cut["w"],
                "cutH": cut["h"],
                "x": nums[4] + root_pivot_x,
                "y": nums[5] + root_pivot_y,
                "pivotX": nums[6],
                "pivotY": nums[7],
                "scaleX": round(nums[8] / 1000.0, 4),
                "scaleY": round(nums[9] / 1000.0, 4),
                "rotationDeg": round(nums[10] / 10.0, 2),
                "z": nums[3],
            }
        )
    out["parts"] = sorted(parts, key=lambda p: (p["z"], p["cutId"]))

    # Trailing section: scale/rot denominators, then the 48 stage pin coordinates.
    units_idx = 3 + part_count
    if units_idx < len(lines):
        units = [cell_int(v) for v in cols_of(lines[units_idx])]
        if len(units) >= 3 and units[0] and units[1]:
            out["scaleUnit"], out["angleUnit"] = int(units[0]), int(units[1])
            if len(units) > 2 and units[2]:
                out["opacityUnit"] = int(units[2])

    pins_idx = units_idx + 1
    pin_count = 0
    if pins_idx < len(lines):
        pin_count = cell_int(lines[pins_idx]) or 0
    pins: list[dict] = []
    for i in range(pin_count):
        row_idx = pins_idx + 1 + i
        if row_idx >= len(lines):
            break
        c = cols_of(lines[row_idx])
        if len(c) < 4:
            continue
        sx, sy = cell_int(c[2]), cell_int(c[3])
        if sx is None or sy is None:
            continue
        pins.append({"x": sx, "y": sy})
    out["stagePins"] = pins
    return out


def build_eoc_chapters(raw: Path, stages_eoc1: list[dict], cotc_map: dict | None = None) -> list[dict]:
    data_dir = raw / "DataLocal"
    normal_rows = read_csv_rows(data_dir / "stageNormal0.csv") if (data_dir / "stageNormal0.csv").exists() else []

    def parse_moon_override(csv_name: str, normal_row_idx: int, name: str) -> dict | None:
        csv_path = data_dir / csv_name
        if not csv_path.exists():
            return None
        rows = read_csv_rows(csv_path)
        if not rows:
            return None
        hdr = [cell_int(c) or 0 for c in rows[0]]
        while len(hdr) < 9:
            hdr.append(0)
        energy, bgm_id, boss_hp, boss_bgm = 50, 4, 0, 4
        if normal_row_idx < len(normal_rows):
            nrow = [cell_int(c) or 0 for c in normal_rows[normal_row_idx]]
            if len(nrow) >= 5:
                energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
        waves: list[dict] = []
        for row in rows[1:]:
            w = parse_stage_wave_row(row)
            if w is not None:
                waves.append(w)
        moon_pos = stages_eoc1[47]["mapPos"] if len(stages_eoc1) > 47 else {"x": 176, "y": 580, "w": 11, "h": 9}
        return {
            "id": 47,
            "code": f"{csv_name[:-4]}",
            "name": name,
            "twIndex": 47,
            "mapPos": moon_pos,
            "energy": energy,
            "width": hdr[0],
            "baseHp": hdr[1],
            "minSpawnInterval": hdr[2],
            "maxSpawnInterval": hdr[3],
            "bgId": hdr[4],
            "maxEnemies": hdr[5],
            "castleId": hdr[6],
            "bgmId": bgm_id,
            "bossBgmHpPercent": boss_hp,
            "bossBgmId": boss_bgm,
            "waves": waves,
        }

    ch2_stages = [
        dict(
            st,
            code=f"eoc2-{st['id']:02d}",
            energy=min(80, st["energy"] + 5),
            baseHp=round(st["baseHp"] * 1.5),
        )
        for st in stages_eoc1
    ]
    moon2 = parse_moon_override("stage49.csv", 51, "月球（第2章·黑暗帝王）")
    if moon2:
        moon2["energy"] = max(moon2["energy"], 75)
        ch2_stages[47] = moon2

    ch3_stages = [
        dict(
            st,
            code=f"eoc3-{st['id']:02d}",
            energy=min(100, st["energy"] + 10),
            baseHp=round(st["baseHp"] * 4.0),
        )
        for st in stages_eoc1
    ]
    moon3 = parse_moon_override("stage50.csv", 52, "月球（第3章·噴噴老師）")
    if moon3:
        moon3["energy"] = max(moon3["energy"], 100)
        ch3_stages[47] = moon3

    # Into the Future (未來篇) Chapters 1-3: stageW04_00..47, stageW05_00..47, stageW06_00..47
    res_dir = raw / "resLocal"
    itf_names: list[str] = []
    itf_name_path = res_dir / "StageName1_tw.csv"
    if itf_name_path.exists():
        itf_names = [l.split("|")[0].strip() for l in itf_name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()]
    itf_cords = read_csv_rows(data_dir / "mapCordData1_tw.csv") if (data_dir / "mapCordData1_tw.csv").exists() else []

    itf_drop_labels = {
        0: "加速",
        1: "寶物雷達",
        2: "土豪貓",
        3: "貓型電腦",
        4: "洞悉先機",
        5: "狙擊手",
        6: "XP",
        11: "貓咪轉蛋券",
        12: "稀有轉蛋券",
        13: "貓罐頭",
    }

    def parse_itf_timed_rewards(norm_rows: list[list[str]], stage_idx: int) -> list[dict]:
        """Timed score rewards: row 2+stageIdx, cols 16+ as (score, itemId, count) triplets."""
        row_idx = 2 + stage_idx
        if not (0 <= row_idx < len(norm_rows)):
            return []
        vals = [cell_int(c) for c in norm_rows[row_idx]]
        rewards: list[dict] = []
        i = 16
        while i + 2 < len(vals):
            score, item, count = vals[i], vals[i + 1], vals[i + 2]
            if score is None or score <= 0 or item is None or item < 0 or count is None or count <= 0:
                break
            if item == 6:
                label = f"XP ×{int(count):,}"
            else:
                label = f"{itf_drop_labels.get(int(item), f'道具 #{int(item)}')} ×{int(count):,}"
            rewards.append({"score": int(score), "itemId": int(item), "count": int(count), "label": label})
            i += 3
        rewards.sort(key=lambda r: r["score"], reverse=True)
        return rewards

    itf_chapters: list[dict] = []
    for itf_idx, (w_num, norm_file) in enumerate([(4, "stageNormal1_0.csv"), (5, "stageNormal1_1.csv"), (6, "stageNormal1_2.csv")], start=1):
        norm_rows = read_csv_rows(data_dir / norm_file) if (data_dir / norm_file).exists() else []
        st_list: list[dict] = []
        for s_idx in range(48):
            csv_path = data_dir / f"stageW{w_num:02d}_{s_idx:02d}.csv"
            if not csv_path.exists():
                continue
            rows = read_csv_rows(csv_path)
            if not rows:
                continue
            hdr = [cell_int(c) or 0 for c in rows[0]]
            while len(hdr) < 9:
                hdr.append(0)
            tw_idx = (45 - s_idx) if s_idx <= 45 else s_idx
            sname = itf_names[tw_idx] if 0 <= tw_idx < len(itf_names) and itf_names[tw_idx] else f"未來篇 第{s_idx + 1}關"
            map_pos = {"x": 500, "y": 320, "w": 40, "h": 40}
            if 0 <= tw_idx < len(itf_cords):
                cv = [cell_int(c) or 0 for c in itf_cords[tw_idx][:4]]
                if len(cv) >= 4:
                    map_pos = {
                        "x": round((cv[0] + cv[2] * 0.5) * WORLD_MAP_CORD_SCALE, 1),
                        "y": round((cv[1] + cv[3] * 0.5) * WORLD_MAP_CORD_SCALE, 1),
                        "w": round(cv[2] * WORLD_MAP_CORD_SCALE, 1),
                        "h": round(cv[3] * WORLD_MAP_CORD_SCALE, 1),
                    }
            energy, bgm_id, boss_hp, boss_bgm = 30, 48, 0, 33
            if s_idx + 2 < len(norm_rows):
                nrow = [cell_int(c) or 0 for c in norm_rows[s_idx + 2]]
                if len(nrow) >= 5:
                    energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
            waves: list[dict] = []
            for row in rows[1:]:
                w = parse_stage_wave_row(row)
                if w is not None:
                    waves.append(w)
            timed_rewards = parse_itf_timed_rewards(norm_rows, s_idx)
            st_obj_itf: dict[str, Any] = {
                "id": s_idx,
                "code": f"itf{itf_idx}-{s_idx:02d}",
                "name": sname,
                "twIndex": tw_idx,
                "mapPos": map_pos,
                "energy": energy,
                "width": hdr[0],
                "baseHp": hdr[1],
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5],
                "castleId": hdr[6],
                "bgmId": bgm_id,
                "bossBgmHpPercent": boss_hp,
                "bossBgmId": boss_bgm,
                "waves": waves,
            }
            if timed_rewards:
                st_obj_itf["timedRewards"] = timed_rewards
            st_list.append(st_obj_itf)
        itf_chapters.append(
            {
                "chapter": 3 + itf_idx,
                "saga": "itf",
                "sagaChapter": itf_idx,
                "name": f"未來篇 第{itf_idx}章",
                "mapImage": "/assets/ui/img018_w.png",
                "costMult": 1.5,
                "enemyMult": 1.0,
                "stages": st_list,
            }
        )

    # Cats of the Cosmos (宇宙篇) Chapters 1-3: stageSpace07..09_00..47.csv + StageName2_tw.csv + Stage_option.csv (3006..3008)
    cotc_names: list[str] = []
    cotc_name_path = res_dir / "StageName2_tw.csv"
    if cotc_name_path.exists():
        cotc_names = [l.split("|")[0].strip() for l in cotc_name_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()]
    stage_opts = load_stage_options(raw)

    cotc_chapters: list[dict] = []
    for cotc_idx, (sp_num, norm_file, opt_map_id) in enumerate(
        [(7, "stageNormal2_0.csv", 3006), (8, "stageNormal2_1.csv", 3007), (9, "stageNormal2_2.csv", 3008)],
        start=1,
    ):
        norm_rows = read_csv_rows(data_dir / norm_file) if (data_dir / norm_file).exists() else []
        st_list: list[dict] = []
        for s_idx in range(48):
            csv_path = data_dir / f"stageSpace{sp_num:02d}_{s_idx:02d}.csv"
            if not csv_path.exists():
                continue
            rows = read_csv_rows(csv_path)
            if not rows:
                continue
            hdr = [cell_int(c) or 0 for c in rows[0]]
            while len(hdr) < 9:
                hdr.append(0)
            tw_idx = (45 - s_idx) if s_idx <= 45 else s_idx
            sname = cotc_names[tw_idx] if 0 <= tw_idx < len(cotc_names) and cotc_names[tw_idx] else f"宇宙篇 第{s_idx + 1}關"
            # Real stage node positions: the 48 pins of MapData_space.mamodel (2860x1960 canvas).
            pins = (cotc_map or {}).get("stagePins") or []
            if s_idx < len(pins):
                pin = pins[s_idx]
                map_pos = {"x": pin["x"], "y": pin["y"], "w": 28, "h": 28}
            else:
                map_pos = {"x": 353, "y": 876, "w": 28, "h": 28}
            energy, bgm_id, boss_hp, boss_bgm = 50, 66, 0, 67
            if s_idx + 2 < len(norm_rows):
                nrow = [cell_int(c) or 0 for c in norm_rows[s_idx + 2]]
                if len(nrow) >= 5:
                    energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
            waves: list[dict] = []
            for row in rows[1:]:
                w = parse_stage_wave_row(row)
                if w is not None:
                    waves.append(w)
            restriction = stage_opts.get((opt_map_id, 0, s_idx))
            st_obj: dict[str, Any] = {
                "id": s_idx,
                "code": f"cotc{cotc_idx}-{s_idx:02d}",
                "name": sname,
                "twIndex": tw_idx,
                "mapPos": map_pos,
                "energy": energy,
                "width": hdr[0],
                "baseHp": hdr[1],
                "minSpawnInterval": hdr[2],
                "maxSpawnInterval": hdr[3],
                "bgId": hdr[4],
                "maxEnemies": hdr[5],
                "castleId": hdr[6],
                "bgmId": bgm_id,
                "bossBgmHpPercent": boss_hp,
                "bossBgmId": boss_bgm,
                "waves": waves,
            }
            if restriction:
                st_obj["restriction"] = restriction
            st_list.append(st_obj)
        cotc_chapters.append(
            {
                "chapter": 6 + cotc_idx,
                "saga": "cotc",
                "sagaChapter": cotc_idx,
                "name": f"宇宙篇 第{cotc_idx}章",
                "mapImage": "/assets/ui/img018_space.png",
                "mapCanvas": {"width": COTC_CANVAS_W, "height": COTC_CANVAS_H},
                "costMult": 1.5,
                "enemyMult": 1.0,
                "stages": st_list,
            }
        )

    return [
        {"chapter": 1, "saga": "eoc", "sagaChapter": 1, "name": "世界篇 第1章", "mapImage": "/assets/ui/img018_tw.png", "costMult": 1.0, "enemyMult": 1.0, "stages": stages_eoc1},
        {"chapter": 2, "saga": "eoc", "sagaChapter": 2, "name": "世界篇 第2章", "mapImage": "/assets/ui/img018_tw.png", "costMult": 1.5, "enemyMult": 1.5, "stages": ch2_stages},
        {"chapter": 3, "saga": "eoc", "sagaChapter": 3, "name": "世界篇 第3章", "mapImage": "/assets/ui/img018_tw.png", "costMult": 2.0, "enemyMult": 4.0, "stages": ch3_stages},
        *itf_chapters,
        *cotc_chapters,
    ]


def build_all_stage_packs(
    raw: Path,
    out: Path,
    items_data: list[dict],
    other_counts: dict[str, int],
    jp_raw: Path | None = None,
) -> dict[str, Any]:
    """Export ALL remaining official TW 15.7.0 + JP 16.0.3 stages into chunked lazy-loaded JSON packs + catalog index."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"
    jp_data_dir = (jp_raw / "DataLocal") if jp_raw is not None else None
    packs_dir = out / "stages_packs"
    packs_dir.mkdir(parents=True, exist_ok=True)

    valid_item_ids = {int(it["id"]) for it in items_data}
    drop_chara_map = load_drop_chara_map(raw, jp_raw)
    stage_opts = load_stage_options(raw, jp_raw)
    map_names = load_merged_map_names(raw, jp_raw)

    def load_stage_names(filename: str) -> list[list[str]]:
        return load_merged_stage_names(raw, jp_raw, filename)

    def load_city_names(filename: str) -> list[str]:
        p = res_dir / filename
        if not p.exists():
            return []
        return [l.split("|")[0].strip() for l in p.read_text(encoding="utf-8-sig", errors="replace").splitlines()]

    pack_buckets: dict[str, dict[str, Any]] = {}
    catalog_maps: list[dict[str, Any]] = []
    cat_stats: dict[str, dict[str, Any]] = {
        "events": {"id": "events", "label": "活動 & 降臨 & 狂亂", "countMaps": 0, "countStages": 0},
        "prison": {"id": "prison", "label": "脫獄大作戰 (JP 16.0)", "countMaps": 0, "countStages": 0},
        "gauntlets": {"id": "gauntlets", "label": "強襲 & 超生命體", "countMaps": 0, "countStages": 0},
        "behemoth": {"id": "behemoth", "label": "超獸討伐全60關", "countMaps": 0, "countStages": 0},
        "outbreaks": {"id": "outbreaks", "label": "不死生物襲來 (432關)", "countMaps": 0, "countStages": 0},
        "collab": {"id": "collab", "label": "聯動活動 & 聯動強襲", "countMaps": 0, "countStages": 0},
        "special": {"id": "special", "label": "特別 / EX / 迷宮 / 競技場 / 道檢", "countMaps": 0, "countStages": 0},
    }
    if jp_raw is None:
        cat_stats.pop("prison", None)
    drop_unit_stage_count = 0

    def register_map(
        pack_file: str,
        category: str,
        map_id: int,
        map_code: str,
        map_name: str,
        stages: list[dict[str, Any]],
    ) -> None:
        nonlocal drop_unit_stage_count
        if not stages:
            return
        pack_buckets.setdefault(pack_file, {})[map_code] = {
            "mapId": map_id,
            "mapCode": map_code,
            "mapName": map_name,
            "category": category,
            "stages": stages,
        }
        drop_cnt = sum(1 for s in stages if s.get("dropUnitAssetId") is not None)
        drop_unit_stage_count += drop_cnt
        cat_stats[category]["countMaps"] += 1
        cat_stats[category]["countStages"] += len(stages)
        catalog_maps.append(
            {
                "pack": pack_file,
                "category": category,
                "mapId": map_id,
                "mapCode": map_code,
                "mapName": map_name,
                "stageCount": len(stages),
                "dropUnitCount": drop_cnt,
                "stages": [
                    {
                        "id": s["id"],
                        "code": s["code"],
                        "name": s["name"],
                        "energy": s["energy"],
                        "baseHp": s["baseHp"],
                        **({"dropUnitAssetId": s["dropUnitAssetId"]} if s.get("dropUnitAssetId") is not None else {}),
                        **({"dropChance": s["dropChance"]} if s.get("dropChance") is not None else {}),
                        **({"dropItemId": s["dropItemId"]} if s.get("dropItemId") is not None else {}),
                        **({"hasRestriction": True} if s.get("restriction") else {}),
                        **({"outbreakChapter": s["outbreakChapter"]} if s.get("outbreakChapter") is not None else {}),
                        **({"cityStageId": s["cityStageId"]} if s.get("cityStageId") is not None else {}),
                    }
                    for s in stages
                ],
            }
        )

    # 1) Zombie Outbreaks (stageZ00..02, Z04..06, Z07..09) + CotC3 Filibuster Invasion (normal & zombie)
    city_names_by_saga = [
        load_city_names("StageName0_tw.csv"),
        load_city_names("StageName1_tw.csv"),
        load_city_names("StageName2_tw.csv"),
    ]
    outbreak_specs = [
        (0, "Z00", 20000, "stageNormal0_0_Z.csv", 0, "世界篇 第1章（不死生物襲來）"),
        (1, "Z01", 20001, "stageNormal0_1_Z.csv", 0, "世界篇 第2章（不死生物襲來）"),
        (2, "Z02", 20002, "stageNormal0_2_Z.csv", 0, "世界篇 第3章（不死生物襲來）"),
        (3, "Z04", 21000, "stageNormal1_0_Z.csv", 1, "未來篇 第1章（不死生物襲來）"),
        (4, "Z05", 21001, "stageNormal1_1_Z.csv", 1, "未來篇 第2章（不死生物襲來）"),
        (5, "Z06", 21002, "stageNormal1_2_Z.csv", 1, "未來篇 第3章（不死生物襲來）"),
        (6, "Z07", 22000, "stageNormal2_0_Z.csv", 2, "宇宙篇 第1章（不死生物襲來）"),
        (7, "Z08", 22001, "stageNormal2_1_Z.csv", 2, "宇宙篇 第2章（不死生物襲來）"),
        (8, "Z09", 22002, "stageNormal2_2_Z.csv", 2, "宇宙篇 第3章（不死生物襲來）"),
    ]
    for ch_idx, z_pref, map_id, norm_file, saga_idx, fallback_mname in outbreak_specs:
        norm_rows = read_csv_rows(data_dir / norm_file) if (data_dir / norm_file).exists() else []
        cnames = city_names_by_saga[saga_idx]
        z_stages: list[dict[str, Any]] = []
        for s_idx in range(48):
            csv_path = data_dir / f"stage{z_pref}_{s_idx:02d}.csv"
            if not csv_path.exists():
                continue
            parsed = parse_two_header_stage_csv(csv_path, default_width=3600, default_base_hp=15000)
            if not parsed:
                continue
            tw_idx = (45 - s_idx) if s_idx <= 45 else s_idx
            cname = cnames[tw_idx] if 0 <= tw_idx < len(cnames) and cnames[tw_idx] else f"第{s_idx + 1}關"
            energy, bgm_id, boss_hp, boss_bgm = 50, 3, 0, 4
            if s_idx + 2 < len(norm_rows):
                nrow = [cell_int(c) or 0 for c in norm_rows[s_idx + 2]]
                if len(nrow) >= 5:
                    energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
            z_stages.append(
                {
                    "id": s_idx,
                    "code": f"z{ch_idx}-{s_idx:02d}",
                    "name": f"{cname}（不死生物）",
                    "mapName": map_names.get(map_id, fallback_mname),
                    "category": "outbreaks",
                    "outbreakChapter": ch_idx,
                    "cityStageId": s_idx,
                    "energy": energy or 30,
                    "bgmId": bgm_id,
                    "bossBgmHpPercent": boss_hp,
                    "bossBgmId": boss_bgm,
                    **parsed,
                }
            )
        register_map("outbreaks.json", "outbreaks", map_id, f"outbreak-ch{ch_idx}", map_names.get(map_id, fallback_mname), z_stages)

    # CotC3 Filibuster Invasion (Normal & Zombie)
    inv_specs = [
        ("stageSpace09_Invasion_00.csv", "stageNormal2_2_Invasion.csv", 23000, "cotc3-invasion", "宇宙篇第3章（議事阻撓貓）", "議事阻撓貓襲來！", 464),
        ("stageSpace09_Invasion_Z_00.csv", "stageNormal2_2_Invasion_Z.csv", 38000, "cotc3-invasion-z", "宇宙篇第3章（不死生物議事阻撓貓）", "不死生物議事阻撓貓！", None),
    ]
    for csv_fn, norm_fn, map_id, mcode, mname, sname, drop_uid in inv_specs:
        csv_path = data_dir / csv_fn
        if not csv_path.exists():
            continue
        parsed = parse_two_header_stage_csv(csv_path, default_width=5000, default_base_hp=400000)
        if not parsed:
            continue
        norm_rows = read_csv_rows(data_dir / norm_fn) if (data_dir / norm_fn).exists() else []
        energy, bgm_id, boss_hp, boss_bgm = 200, 66, 99, 67
        if len(norm_rows) > 2:
            nrow = [cell_int(c) or 0 for c in norm_rows[2]]
            if len(nrow) >= 5:
                energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
        st_obj: dict[str, Any] = {
            "id": 0,
            "code": f"{mcode}-00",
            "name": sname,
            "mapName": map_names.get(map_id, mname),
            "category": "outbreaks",
            "energy": energy or 200,
            "bgmId": bgm_id,
            "bossBgmHpPercent": boss_hp,
            "bossBgmId": boss_bgm,
            **parsed,
        }
        if drop_uid is not None:
            st_obj["dropUnitAssetId"] = drop_uid
            st_obj["dropChance"] = 100
        register_map("outbreaks.json", "outbreaks", map_id, mcode, map_names.get(map_id, mname), [st_obj])

    # 2) Generic family exporter covering ALL remaining official TW 15.7.0 stage prefixes
    # (pack_file, category, code_prefix, stage_csv_prefix, msd_prefix, map_id_base, stage_name_csv, fallback_group_label)
    family_specs = [
        ("events_s.json", "events", "rs", "stageRS", "MapStageDataS_", 1000, "StageName_RS_tw.csv", "活動關卡"),
        ("gauntlets_a.json", "gauntlets", "ra", "stageRA", "MapStageDataA_", 24000, "StageName_RA_tw.csv", "強襲關卡"),
        ("behemoth_q.json", "behemoth", "rq", "stageRQ", "MapStageDataQ_", 31000, "StageName_RQ_tw.csv", "超獸討伐"),
        ("collab_c.json", "collab", "rc", "stageRC", "MapStageDataC_", 2000, "StageName_RC_tw.csv", "聯動活動"),
        ("collab_ca.json", "collab", "rca", "stageRCA", "MapStageDataCA_", 27000, "StageName_RCA_tw.csv", "聯動強襲"),
        ("special_misc.json", "special", "ex", "stageEX", "MapStageDataRE_", 4000, "StageName_RE_tw.csv", "EX 續關"),
        ("special_misc.json", "special", "rsr", "stageRSR", "MapStageDataSR_", 36000, "StageName_RSR_tw.csv", "異次元競技場"),
        ("special_misc.json", "special", "lab", "stageL", "MapStageDataL_", 33000, "StageName_L_tw.csv", "地底迷宮"),
        ("special_misc.json", "special", "rh", "stageRH", "MapStageDataH_", 25000, "StageName_RH_tw.csv", "謎團 / 獵人地圖"),
        ("special_misc.json", "special", "rb", "stageRB", "MapStageDataB_", 14000, "StageName_RB_tw.csv", "特別 / 舊活動"),
        ("special_misc.json", "special", "rr", "stageRR", "MapStageDataR_", 11000, "StageName_RR_tw.csv", "排行賽會場"),
        ("special_misc.json", "special", "rg", "stageG", "MapStageDataG_", 37000, "StageName_G_tw.csv", "貓咪道檢定"),
        ("special_misc.json", "special", "rpr", "stageRPR", "MapStageDataPR_", 39000, "StageName_RPR_tw.csv", "特別祭典"),
        ("special_misc.json", "special", "rm", "stageRM", "MapStageDataM_", 12000, "StageName_RM_tw.csv", "挑戰賽"),
    ]

    # Official JP 16.0.3 14th Anniv Prison Break (脱獄大作戦) chapter completion cat rewards (Missions 9795/9797/9799/9793)
    prison_final_drops: dict[tuple[int, int], int] = {
        (1, 14): 882,  # 無実の監獄 -> 監獄ネコ
        (2, 14): 883,  # 鉄壁の中庭 -> 監獄ネコガール
        (3, 14): 884,  # 逃がさずの森 -> 監獄タンクネコ
        (4, 29): 885,  # 脱獄王への道 -> 監獄ちびネコ
    }

    for pack_file, category, code_pref, csv_pref, msd_pref, map_base, sname_file, fallback_label in family_specs:
        snames_rows = load_stage_names(sname_file)
        # Group all stage files by numeric (map_idx, st_idx): TW primary, JP supplements missing files
        files_by_map_dict: dict[int, dict[int, Path]] = {}
        pref_len = len(csv_pref)
        for src_dir in [data_dir] + ([jp_data_dir] if jp_data_dir is not None else []):
            if not src_dir.exists():
                continue
            for p in src_dir.glob(f"{csv_pref}*.csv"):
                tail = p.stem[pref_len:]
                if "_" not in tail:
                    continue
                m_str, s_str = tail.split("_", 1)
                if not (m_str.isdigit() and s_str.isdigit()):
                    continue
                m_idx, s_idx = int(m_str), int(s_str)
                files_by_map_dict.setdefault(m_idx, {}).setdefault(s_idx, p)

        for map_idx in sorted(files_by_map_dict):
            eff_pack_file = pack_file
            eff_category = category
            if csv_pref == "stageRPR" and map_idx >= 1 and "prison" in cat_stats:
                eff_pack_file = "prison_pr.json"
                eff_category = "prison"
            map_id = map_base + map_idx
            map_name = map_names.get(map_id) or f"{fallback_label} #{map_idx:03d}"
            msd_path = data_dir / f"{msd_pref}{map_idx:03d}.csv"
            if not msd_path.exists() and jp_data_dir is not None:
                jp_msd = jp_data_dir / f"{msd_pref}{map_idx:03d}.csv"
                if jp_msd.exists():
                    msd_path = jp_msd
            msd_rows = read_csv_rows(msd_path) if msd_path.exists() else []
            names_row = snames_rows[map_idx] if map_idx < len(snames_rows) else []
            map_stages: list[dict[str, Any]] = []

            for st_idx, csv_path in sorted(files_by_map_dict[map_idx].items(), key=lambda x: x[0]):
                parsed = parse_two_header_stage_csv(csv_path, default_width=4400, default_base_hp=100000)
                if not parsed:
                    continue
                energy, bgm_id, boss_hp, boss_bgm = 100, 3, 99, 4
                drop_info: dict[str, int] = {}
                if st_idx + 2 < len(msd_rows):
                    nrow = [cell_int(c) or 0 for c in msd_rows[st_idx + 2]]
                    if len(nrow) >= 5:
                        energy, bgm_id, boss_hp, boss_bgm = nrow[0], nrow[2], nrow[3], nrow[4]
                    drop_info = extract_msd_drop(nrow, drop_chara_map, valid_item_ids)
                if csv_pref == "stageRPR" and (map_idx, st_idx) in prison_final_drops:
                    drop_info["dropUnitAssetId"] = prison_final_drops[(map_idx, st_idx)]
                    drop_info["dropChance"] = 100
                raw_sname = names_row[st_idx] if st_idx < len(names_row) else ""
                st_name = raw_sname if raw_sname else f"{map_name} 第{st_idx + 1}關"
                restriction = stage_opts.get((map_id, 0, st_idx)) or stage_opts.get((map_id, 0, -1))
                st_obj = {
                    "id": st_idx,
                    "code": f"{code_pref}-{map_idx:03d}-{st_idx:02d}",
                    "name": st_name,
                    "mapName": map_name,
                    "category": eff_category,
                    "energy": max(0, energy),
                    "bgmId": bgm_id,
                    "bossBgmHpPercent": boss_hp,
                    "bossBgmId": boss_bgm,
                    **parsed,
                }
                st_obj.update(drop_info)
                if restriction:
                    st_obj["restriction"] = restriction
                map_stages.append(st_obj)

            register_map(eff_pack_file, eff_category, map_id, f"{code_pref}-{map_idx:03d}", map_name, map_stages)

    # Write chunked pack JSON files
    for pack_file, payload in pack_buckets.items():
        p_path = packs_dir / pack_file
        p_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"stages_packs/{pack_file}: {p_path.stat().st_size / 1024:.1f} KB ({len(payload)} maps)")

    pack_stages = sum(m["stageCount"] for m in catalog_maps)
    total_all = pack_stages + sum(other_counts.values())
    return {
        "summary": {
            "totalAllStages": total_all,
            "packStages": pack_stages,
            "packMaps": len(catalog_maps),
            "dropUnitStages": drop_unit_stage_count,
            **other_counts,
        },
        "categories": list(cat_stats.values()),
        "maps": catalog_maps,
    }


def build_treasures(raw: Path, eoc_chapters: list[dict]) -> list[dict]:
    """Export all 9 mainline chapters x 11 official TW 15.7.0 Treasure Sets (99 sets total)."""
    data_dir = raw / "DataLocal"
    res_dir = raw / "resLocal"

    chapter_specs = [
        (0, "treasureData0.csv", "Treasure3_0_tw.csv"),
        (1, "treasureData0.csv", "Treasure3_0_tw.csv"),
        (2, "treasureData0.csv", "Treasure3_0_tw.csv"),
        (3, "treasureData1.csv", "Treasure3_1_tw.csv"),
        (4, "treasureData1.csv", "Treasure3_1_tw.csv"),
        (5, "treasureData1.csv", "Treasure3_1_tw.csv"),
        (6, "treasureData2_0.csv", "Treasure3_2_0_tw.csv"),
        (7, "treasureData2_1.csv", "Treasure3_2_1_tw.csv"),
        (8, "treasureData2_2.csv", "Treasure3_2_2_tw.csv"),
    ]

    out_chapters: list[dict] = []
    for ch_idx, td_file, t3_file in chapter_specs:
        if ch_idx >= len(eoc_chapters):
            continue
        ch = eoc_chapters[ch_idx]
        td_path = data_dir / td_file
        t3_path = res_dir / t3_file
        if not td_path.exists():
            continue
        td_rows = read_csv_rows(td_path)
        t3_lines = (
            t3_path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
            if t3_path.exists()
            else []
        )
        stages_by_id = {st["id"]: st for st in ch["stages"]}
        sets: list[dict] = []
        for s_idx in range(11):
            stage_row = td_rows[11 + s_idx] if 11 + s_idx < len(td_rows) else []
            eff_row = td_rows[33 + s_idx] if 33 + s_idx < len(td_rows) else []
            raw_ids = [cell_int(c) for c in stage_row]
            stage_entries: list[dict] = []
            for raw_id in raw_ids:
                if raw_id is None or raw_id < 0:
                    continue
                st_id = (45 - raw_id) if raw_id <= 45 else raw_id
                st = stages_by_id.get(st_id)
                if st:
                    stage_entries.append(
                        {
                            "stageId": st["id"],
                            "stageCode": st["code"],
                            "stageName": st["name"],
                        }
                    )
            eff_val = cell_int(eff_row[0]) if len(eff_row) > 0 and cell_int(eff_row[0]) is not None else 0
            eff_type = cell_int(eff_row[1]) if len(eff_row) > 1 and cell_int(eff_row[1]) is not None else 0

            parts = [p.strip() for p in t3_lines[s_idx].split("|")] if s_idx < len(t3_lines) else []
            set_name = parts[0] if parts and parts[0] else f"寶物組 #{s_idx + 1}"
            set_desc = "".join(p for p in parts[1:] if p and p != "＠")

            sets.append(
                {
                    "id": s_idx,
                    "chapterIdx": ch_idx,
                    "name": set_name,
                    "description": set_desc,
                    "effectType": eff_type,
                    "effectValue": eff_val,
                    "stages": stage_entries,
                }
            )
        out_chapters.append(
            {
                "chapterIdx": ch_idx,
                "chapter": ch["chapter"],
                "saga": ch["saga"],
                "name": ch["name"],
                "sets": sets,
            }
        )
    return out_chapters


def export_core_audio(raw: Path, assets: Path) -> list[str]:
    from export_audio import export_all_audio
    stats = export_all_audio(raw, assets / "audio")
    return [f"ogg:{stats['ogg']}", f"wav:{stats['wav_from_caf']}"]


def parse_imgcut(path: Path, keep_all: bool = False) -> tuple[str, list[dict]] | None:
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
        if not keep_all and (w < 2 or h < 2):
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


def parse_mamodel(path: Path) -> dict | None:
    lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    if len(lines) < 4 or lines[0].strip() not in ("[modelanim:model]", "[modelanim:model2]"):
        return None
    try:
        part_count = int(lines[2].strip())
    except ValueError:
        return None
    parts: list[dict] = []
    idx = 3
    for _ in range(part_count):
        if idx >= len(lines):
            break
        cols = lines[idx].split(",", 13)
        idx += 1
        if len(cols) < 14:
            # model2 sometimes glues an extra trailing number to the part name
            cols = lines[idx - 1].split(",")
            tail = ",".join(cols[13:]) if len(cols) > 13 else ""
            part_name = re.sub(r"^[-+]?\d+", "", tail).strip()
            cols = cols[:13] + [part_name]
        nums = [cell_int(c) or 0 for c in cols[:13]]
        while len(nums) < 13:
            nums.append(0)
        parts.append(
            {
                "parent": nums[0],
                "unitId": nums[1],
                "imgcut": nums[2],
                "zDepth": nums[3],
                "posX": nums[4],
                "posY": nums[5],
                "pivX": nums[6],
                "pivY": nums[7],
                "scaleX": nums[8],
                "scaleY": nums[9],
                "angle": nums[10],
                "opacity": nums[11],
                "glow": nums[12],
                "name": cols[13].strip() if len(cols) > 13 else "",
            }
        )
    scale_unit, angle_unit, opacity_unit = 1000, 3600, 255
    if idx < len(lines):
        units_cols = [cell_int(c) for c in lines[idx].split(",")]
        if len(units_cols) >= 3 and units_cols[0] and units_cols[1] and units_cols[2]:
            scale_unit, angle_unit, opacity_unit = int(units_cols[0]), int(units_cols[1]), int(units_cols[2])
        idx += 1
    base_x, base_y = 0, 0
    if idx < len(lines):
        conf_count = cell_int(lines[idx].split(",")[0]) or 0
        if conf_count > 0 and idx + 1 < len(lines):
            conf_cols = [cell_int(c) for c in lines[idx + 1].split(",")]
            if len(conf_cols) >= 4:
                base_x = int(conf_cols[2] or 0)
                base_y = int(conf_cols[3] or 0)
    return {
        "parts": parts,
        "scaleUnit": scale_unit,
        "angleUnit": angle_unit,
        "opacityUnit": opacity_unit,
        "baseX": base_x,
        "baseY": base_y,
    }


def parse_maanim(path: Path, anim_id: str) -> dict | None:
    lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    if len(lines) < 3 or lines[0].strip() not in ("[modelanim:animation]", "[modelanim:animation2]"):
        return None
    try:
        track_count = int(lines[2].strip())
    except ValueError:
        return None
    tracks: list[dict] = []
    duration = 1
    idx = 3
    for _ in range(track_count):
        if idx >= len(lines):
            break
        hdr = lines[idx].split(",", 5)
        idx += 1
        if len(hdr) < 3:
            continue
        part_id = cell_int(hdr[0]) or 0
        mod_id = cell_int(hdr[1]) or 0
        loop = cell_int(hdr[2]) if len(hdr) > 2 and cell_int(hdr[2]) is not None else 1
        min_val = cell_int(hdr[3]) if len(hdr) > 3 and cell_int(hdr[3]) is not None else 0
        max_val = cell_int(hdr[4]) if len(hdr) > 4 and cell_int(hdr[4]) is not None else 0
        if idx >= len(lines):
            break
        kf_count = cell_int(lines[idx]) or 0
        idx += 1
        keyframes: list[list[int]] = []
        for _ in range(kf_count):
            if idx >= len(lines):
                break
            cols = [cell_int(c) or 0 for c in lines[idx].split(",")[:4]]
            idx += 1
            while len(cols) < 4:
                cols.append(0)
            keyframes.append(cols)
            if cols[0] > duration:
                duration = cols[0]
        if keyframes:
            tracks.append(
                {
                    "partId": part_id,
                    "modId": mod_id,
                    "loop": loop,
                    "minVal": min_val,
                    "maxVal": max_val,
                    "keyframes": keyframes,
                }
            )
    return {
        "id": anim_id,
        "label": ANIM_LABELS.get(anim_id, f"动作 {anim_id}"),
        "duration": max(1, duration),
        "tracks": tracks,
    }


def resolve_first(dirs: list[Path], candidates: list[str]) -> Path | None:
    for name in candidates:
        for d in dirs:
            p = d / name
            if p.exists() and not is_placeholder_png(p):
                return p
    return None


ANIM_EXPORT_STATS: dict[str, int] = {"written": 0, "reused": 0, "pngCopied": 0, "pngReused": 0}


def export_anim_bundles(
    raw: Path,
    assets: Path,
    units: list[dict],
    enemies: list[dict],
    stages_eoc1: list[dict] | None = None,
    force_anims: bool = False,
    jp_raw: Path | None = None,
) -> list[dict]:
    """Export static per-sprite animation bundles (imgcut + mamodel + maanim -> single JSON).

    Fully incremental: when a bundle already exists (and ``--force-anims`` was not passed)
    only a lightweight catalog entry is produced, no .maanim/.json re-parsing.
    When ``jp_raw`` is provided, missing sprites and TW stripped placeholders (which redirect
    to 000_f.png / 000_c.png / 000_e.png) are resolved atomically from JP 16.0.3.
    """
    # Local overrides Server where non-placeholder
    tw_anim_dirs = [raw / "ImageDataLocal", raw / "Server" / "ImageDataServer"]
    tw_num_dirs = [raw / "NumberLocal", raw / "Server" / "NumberServer", raw / "ImageLocal", raw / "Server" / "ImageServer"]
    jp_anim_dirs = (
        [jp_raw / "ImageDataLocal", jp_raw / "Server" / "ImageDataServer"] if jp_raw is not None else []
    )
    jp_num_dirs = (
        [jp_raw / "NumberLocal", jp_raw / "Server" / "NumberServer", jp_raw / "ImageLocal", jp_raw / "Server" / "ImageServer"]
        if jp_raw is not None
        else []
    )
    dummy_redirect_pngs = {"000_f.png", "000_c.png", "000_s.png", "000_e.png"}
    out_dir = assets / "anims"
    out_dir.mkdir(parents=True, exist_ok=True)

    catalog: list[dict] = []
    stats = ANIM_EXPORT_STATS
    for k in stats:
        stats[k] = 0

    def make_entry(
        key: str,
        kind: str,
        entity_id: int,
        asset_id: int,
        name: str,
        anim_keys: list[str],
        form_index: int | None = None,
        form_letter: str | None = None,
    ) -> dict:
        entry: dict[str, Any] = {
            "key": key,
            "kind": kind,
            "id": entity_id,
            "assetId": asset_id,
            "name": name,
            "bundleUrl": f"/assets/anims/{key}.json",
            "anims": anim_keys,
        }
        if form_index is not None:
            entry["formIndex"] = form_index
            entry["formLetter"] = form_letter
        return entry

    def copy_png(img_path: Path) -> None:
        dest_png = out_dir / img_path.name
        if dest_png.exists() and dest_png.stat().st_size == img_path.stat().st_size:
            stats["pngReused"] += 1
            return
        shutil.copy2(img_path, dest_png)
        stats["pngCopied"] += 1

    def jp_has_real_sprite_over_tiny_tw(stem: str, png_path: Path) -> bool:
        """True when a TW sprite PNG is a tiny (<3500B) blank/stripped placeholder while JP ships a >2x larger real spritesheet (e.g. #356 ノラ)."""
        if jp_raw is None or not png_path.exists():
            return False
        cur_size = png_path.stat().st_size
        if cur_size >= 3500:
            return False
        jp_png = resolve_first(jp_num_dirs, [f"{stem}.png"])
        return jp_png is not None and jp_png.stat().st_size > cur_size * 2

    def resolve_source_bundle(
        stem: str,
        asset_id: int,
        anim_dirs: list[Path],
        num_dirs: list[Path],
        prefer_tw_imgcut: bool,
        reject_dummy_redirect: bool,
    ) -> tuple[list[dict], dict, Path, list[Path]] | None:
        cut_cands = [f"i{stem}_tw.imgcut", f"{stem}.imgcut"] if prefer_tw_imgcut else [f"{stem}.imgcut"]
        cut_path = resolve_first(anim_dirs, cut_cands)
        model_path = resolve_first(anim_dirs, [f"{stem}.mamodel"])
        if not cut_path or not model_path:
            return None
        parsed_cut = parse_imgcut(cut_path, keep_all=True)
        model = parse_mamodel(model_path)
        if not parsed_cut or not model:
            return None
        img_name, raw_cuts = parsed_cut
        if asset_id != 0 and img_name in dummy_redirect_pngs:
            # Legitimate variants like #129 黃金健美貓 share Basic Cat's imgcut layout (000_c.png)
            # while shipping their own full spritesheet (129_c.png, 43KB). Prefer own-stem if real.
            own_cands = [f"i{stem}_tw.png", f"{stem}.png"] if prefer_tw_imgcut else [f"{stem}.png"]
            own_path = resolve_first(num_dirs, own_cands)
            if own_path is not None and own_path.stat().st_size >= 3500:
                img_path = own_path
            elif reject_dummy_redirect:
                return None
            else:
                img_path = resolve_first(num_dirs, [img_name, *own_cands])
                if not img_path:
                    return None
        else:
            img_cands = [img_name, f"i{stem}_tw.png", f"{stem}.png"] if prefer_tw_imgcut else [img_name, f"{stem}.png"]
            img_path = resolve_first(num_dirs, img_cands)
            if not img_path:
                return None
        if reject_dummy_redirect and asset_id != 0 and jp_has_real_sprite_over_tiny_tw(stem, img_path):
            return None
        return raw_cuts, model, img_path, anim_dirs

    def export_one(
        key: str,
        stem: str,
        kind: str,
        entity_id: int,
        asset_id: int,
        name: str,
        form_index: int | None = None,
        form_letter: str | None = None,
    ) -> None:
        bundle_path = out_dir / f"{key}.json"
        # --- Incremental fast path: reuse existing bundle when its sprite PNG is in place ---
        if not force_anims and bundle_path.exists() and bundle_path.stat().st_size > 100:
            try:
                existing = json.loads(bundle_path.read_text(encoding="utf-8"))
            except Exception:
                existing = None
            if existing and existing.get("anims") and isinstance(existing.get("model"), dict) and "baseY" in existing["model"]:
                png_name = Path(str(existing.get("image") or "")).name
                is_tw_dummy_redirect = jp_raw is not None and asset_id != 0 and png_name in dummy_redirect_pngs
                is_tw_tiny_dummy = (
                    jp_raw is not None
                    and asset_id != 0
                    and bool(png_name)
                    and jp_has_real_sprite_over_tiny_tw(stem, out_dir / png_name)
                )
                if png_name and not is_tw_dummy_redirect and not is_tw_tiny_dummy and (out_dir / png_name).exists():
                    stats["reused"] += 1
                    catalog.append(
                        make_entry(
                            key,
                            kind,
                            entity_id,
                            asset_id,
                            name,
                            list(existing["anims"].keys()),
                            form_index,
                            form_letter,
                        )
                    )
                    return

        resolved = resolve_source_bundle(
            stem,
            asset_id,
            tw_anim_dirs,
            tw_num_dirs,
            prefer_tw_imgcut=True,
            reject_dummy_redirect=(jp_raw is not None),
        )
        if resolved is None and jp_raw is not None:
            resolved = resolve_source_bundle(
                stem,
                asset_id,
                jp_anim_dirs,
                jp_num_dirs,
                prefer_tw_imgcut=False,
                reject_dummy_redirect=False,
            )
        if resolved is None and jp_raw is not None:
            # Final fallback: if JP didn't have it either, allow TW even if it redirected
            resolved = resolve_source_bundle(
                stem,
                asset_id,
                tw_anim_dirs,
                tw_num_dirs,
                prefer_tw_imgcut=True,
                reject_dummy_redirect=False,
            )
        if resolved is None:
            return

        raw_cuts, model, img_path, chosen_anim_dirs = resolved
        copy_png(img_path)

        anims: dict[str, dict] = {}
        for anim_id in ("00", "01", "02", "03", "04", "05"):
            ma_path = resolve_first(chosen_anim_dirs, [f"{stem}{anim_id}.maanim"])
            if not ma_path:
                continue
            parsed_anim = parse_maanim(ma_path, anim_id)
            if parsed_anim:
                anims[anim_id] = parsed_anim

        if not anims:
            return

        cuts = [{"x": c["x"], "y": c["y"], "w": c["w"], "h": c["h"]} for c in raw_cuts]
        bundle = {
            "key": key,
            "image": f"/assets/anims/{img_path.name}",
            "cuts": cuts,
            "model": model,
            "anims": anims,
        }
        bundle_path.write_text(json.dumps(bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        stats["written"] += 1
        catalog.append(make_entry(key, kind, entity_id, asset_id, name, list(anims.keys()), form_index, form_letter))

    # 1. ALL forms (f, c, s, u) of ALL units
    for u in units:
        for fi, form in enumerate(u["forms"]):
            if fi >= len(FORM_LETTERS):
                break
            fl = FORM_LETTERS[fi]
            stem = f"{u['assetId']:03d}_{fl}"
            export_one(
                key=f"cat_{stem}",
                stem=stem,
                kind="cat",
                entity_id=u["id"],
                asset_id=u["assetId"],
                name=f"{form['name']} (#{u['id']:03d} 第{fi + 1}形態)",
                form_index=fi,
                form_letter=fl,
            )

    # 2. ALL enemies (enemy_NNN_e)
    for e in enemies:
        eid = e["id"]
        stem = f"{eid:03d}_e"
        export_one(
            key=f"enemy_{stem}",
            stem=stem,
            kind="enemy",
            entity_id=eid,
            asset_id=eid,
            name=f"{e['name']} (E#{eid:03d})",
        )

    # 3. Battle FX animations: death soul, cannon fire, gacha capsules
    fx_specs = [
        ("fx_soul", "battle_soul_000", "battle_soul_000", "battle_soul_000"),
        ("fx_cannon_castle", "nyankoCastle_001_00_00", "nyankoCastle_001_00_00", "nyankoCastle_001_00_00"),
        ("fx_gatya_normal", "gatya_000", "gatya_000_spin_01ren", "gatya_000_spin_01ren"),
        ("fx_gatya_rare", "gatya_001", "gatya_001_spin_01ren", "gatya_001_spin_01ren"),
    ]
    for fx_key, cut_stem, model_stem, anim_stem in fx_specs:
        bundle_path = out_dir / f"{fx_key}.json"
        if not force_anims and bundle_path.exists() and bundle_path.stat().st_size > 100:
            try:
                existing = json.loads(bundle_path.read_text(encoding="utf-8"))
            except Exception:
                existing = None
            if existing and existing.get("anims") and isinstance(existing.get("model"), dict) and "baseY" in existing["model"]:
                png_name = Path(str(existing.get("image") or "")).name
                if png_name and (out_dir / png_name).exists():
                    continue
        cut_path = resolve_first(tw_anim_dirs, [f"{cut_stem}.imgcut"])
        model_path = resolve_first(tw_anim_dirs, [f"{model_stem}.mamodel"])
        ma_path = resolve_first(tw_anim_dirs, [f"{anim_stem}.maanim"])
        if not cut_path or not model_path or not ma_path:
            continue
        parsed_cut = parse_imgcut(cut_path, keep_all=True)
        model = parse_mamodel(model_path)
        parsed_anim = parse_maanim(ma_path, "00")
        if not parsed_cut or not model or not parsed_anim:
            continue
        img_name, raw_cuts = parsed_cut
        img_path = resolve_first(tw_num_dirs, [img_name, f"{cut_stem}.png"])
        if not img_path:
            continue
        copy_png(img_path)
        bundle = {
            "key": fx_key,
            "image": f"/assets/anims/{img_path.name}",
            "cuts": [{"x": c["x"], "y": c["y"], "w": c["w"], "h": c["h"]} for c in raw_cuts],
            "model": model,
            "anims": {"00": parsed_anim},
        }
        bundle_path.write_text(json.dumps(bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        stats["written"] += 1

    return catalog


def build_atlases(raw: Path, assets: Path, jp_raw: Path | None = None) -> list[dict]:
    ui_assets_dir = assets / "ui"
    ui_sources: list[Path] = []
    if jp_raw is not None:
        ui_sources.extend([jp_raw / "Server" / "ImageServer", jp_raw / "ImageLocal"])
    ui_sources.extend([raw / "Server" / "ImageServer", raw / "ImageLocal"])
    merge_asset_dirs(ui_sources, ui_assets_dir)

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


def audit_coverage(raw: Path, units: list[dict], assets: Path, anim_catalog: list[dict], stages_eoc1: list[dict]) -> dict:
    ui_dir = assets / "ui"
    cat_keys = {a["key"] for a in anim_catalog if a["kind"] == "cat"}
    enemy_ids_ready = {a["id"] for a in anim_catalog if a["kind"] == "enemy"}
    ch1_enemy_ids = {w["enemyId"] for st in stages_eoc1 for w in st["waves"]}

    basic_cats_ready = sum(1 for aid in range(10) if f"cat_{aid:03d}_f" in cat_keys)
    bgs_ready = sum(
        1
        for i in range(16)
        if (ui_dir / f"bg{i:03d}.png").exists() and not is_placeholder_png(ui_dir / f"bg{i:03d}.png")
    )
    units_with_icon = sum(1 for u in units if u["icon"])

    return {
        "unitsWithIcon": units_with_icon,
        "totalUnits": len(units),
        "basicCatsReady": basic_cats_ready,
        "basicCatsTotal": 10,
        "ch1EnemiesReady": len(enemy_ids_ready & ch1_enemy_ids),
        "ch1EnemiesTotal": len(ch1_enemy_ids),
        "coreBgsReady": bgs_ready,
        "coreBgsTotal": 16,
        "animBundlesExported": len(anim_catalog),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--assets", required=True)
    ap.add_argument("--jp-raw", default=None, help="Optional JP supplement raw dir (overlays missing cats/forms/enemies/stages/anims)")
    ap.add_argument("--force-anims", action="store_true", help="Re-export every animation bundle, ignoring the incremental cache")
    args = ap.parse_args()

    raw = Path(args.raw)
    out = Path(args.out)
    assets = Path(args.assets)
    jp_raw = Path(args.jp_raw) if args.jp_raw and Path(args.jp_raw).exists() else None
    out.mkdir(parents=True, exist_ok=True)
    assets.mkdir(parents=True, exist_ok=True)

    # Pre-merge UI assets (including JP 16.0.3 gacha banners & backgrounds) before gacha/atlas builders check assets/ui
    ui_dir = assets / "ui"
    ui_dir.mkdir(parents=True, exist_ok=True)
    ui_sources: list[Path] = []
    if jp_raw is not None:
        ui_sources.extend([jp_raw / "Server" / "ImageServer", jp_raw / "ImageLocal"])
    ui_sources.extend([raw / "Server" / "ImageServer", raw / "ImageLocal"])
    merge_asset_dirs(ui_sources, ui_dir)

    units = build_units(raw, assets, jp_raw=jp_raw)
    enemies = build_enemies(raw, jp_raw=jp_raw)
    world_map_data = build_world_map(raw, assets)
    cotc_map_data = build_cotc_map(raw, assets)
    stages_eoc1 = build_stages_eoc1(raw)
    eoc_chapters = build_eoc_chapters(raw, stages_eoc1, cotc_map_data)
    all_eoc_stages = [st for ch in eoc_chapters[:3] for st in ch["stages"]]
    bgs = build_bgs(raw, jp_raw=jp_raw)
    combos_data = build_combos(raw, jp_raw=jp_raw)
    gacha_pools = build_gacha_pools(raw, units, assets, jp_raw=jp_raw)
    items_data = build_items(raw, assets)
    item_shop_data = build_item_shop(raw, assets)
    medals_data = build_medals(raw, assets)
    official_missions_data = build_official_missions(raw, units)
    talent_orbs_data = build_talent_orbs(raw, jp_raw=jp_raw)
    talents_data = build_talents(raw, jp_raw=jp_raw, combos_data=combos_data)
    catfruit_stages = build_catfruit_stages(raw)
    user_rank_data = build_user_rank(raw)
    cannons_data = build_cannons(raw, assets)
    castle_mix_data = build_castle_mix(raw)
    sol_chapters = build_stages_sol(raw)
    gamatoto_data = build_gamatoto(raw, assets)
    event_stages = build_event_stages(raw)
    ul_chapters = build_stages_ul(raw)
    aku_stages = build_stages_aku(raw)
    zl_chapters = build_stages_zl(raw, jp_raw=jp_raw)
    tower_stages = build_stages_tower(raw)
    dojo_stages = build_stages_dojo(raw)
    other_stage_counts = {
        "mainlineStages": sum(len(ch["stages"]) for ch in eoc_chapters),
        "solStages": sum(len(ch["stages"]) for ch in sol_chapters),
        "ulStages": sum(len(ch["stages"]) for ch in ul_chapters),
        "zlStages": sum(len(ch["stages"]) for ch in zl_chapters),
        "akuStages": len(aku_stages),
        "towerStages": sum(len(t["floors"]) for t in tower_stages.get("towers", [])),
        "dojoStages": len(dojo_stages),
    }
    stages_catalog = build_all_stage_packs(raw, out, items_data, other_stage_counts, jp_raw=jp_raw)
    treasures_data = build_treasures(raw, eoc_chapters)
    charagroups_data = build_charagroups(raw)
    for src_img in (
        raw / "Server" / "ImageServer" / "img018_space.png",
        raw / "ImageLocal" / "img011_01_chapter_space.png",
    ):
        if src_img.exists():
            dst_img = ui_dir / src_img.name
            if not dst_img.exists() or dst_img.stat().st_size != src_img.stat().st_size:
                shutil.copy2(src_img, dst_img)
    atlases = build_atlases(raw, assets, jp_raw=jp_raw)
    anim_catalog = export_anim_bundles(raw, assets, units, enemies, all_eoc_stages, force_anims=args.force_anims, jp_raw=jp_raw)
    core_audio = export_core_audio(raw, assets)
    coverage = audit_coverage(raw, units, assets, anim_catalog, stages_eoc1)

    combos = len(combos_data)
    data_files = len(list((raw / "DataLocal").glob("*"))) if (raw / "DataLocal").exists() else 0

    summary = {
        "version": "15.7.0+JP16.0.3" if jp_raw is not None else "15.7.0",
        "region": "TW+JP" if jp_raw is not None else "TW",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "counts": {
            "units": len(units),
            "forms": sum(len(u["forms"]) for u in units),
            "enemies": len(enemies),
            "combos": combos,
            "dataFiles": data_files,
            "atlases": len(atlases),
            "stagesEoc1": len(stages_eoc1),
            "totalAllStages": stages_catalog["summary"]["totalAllStages"],
            "animBundles": len(anim_catalog),
            "animBundlesExported": ANIM_EXPORT_STATS["written"],
            "animBundlesReused": ANIM_EXPORT_STATS["reused"],
            "animPngsCopied": ANIM_EXPORT_STATS["pngCopied"],
            "items": len(items_data),
            "itemShop": len(item_shop_data),
            "cannons": len(cannons_data),
            "castleMixRecipes": len(castle_mix_data),
            "gachaBanners": len(gacha_pools),
            "medals": len(medals_data),
            "officialMissions": len(official_missions_data),
            "talentOrbs": len(talent_orbs_data.get("orbs", [])),
            "audioTracks": len(core_audio),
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
    # stages_eoc1.json superseded by stages_eoc.json (unused in src/)
    dump("stages_eoc.json", eoc_chapters)
    dump("world_map.json", world_map_data)
    dump("cotc_map.json", cotc_map_data)
    dump("bgs.json", bgs)
    dump("combos.json", combos_data)
    dump("gacha.json", gacha_pools)
    dump("items.json", items_data)
    # item_shop.json removed with ItemShopModal in Milestone G (unused in src/)
    dump("medals.json", medals_data)
    dump("missions_official.json", official_missions_data)
    dump("talent_orbs.json", talent_orbs_data)
    dump("talents.json", talents_data)
    dump("stages_catfruit.json", catfruit_stages)
    dump("user_rank.json", user_rank_data)
    dump("cannons.json", cannons_data)
    dump("castle_mix.json", castle_mix_data)
    dump("stages_sol.json", sol_chapters)
    dump("gamatoto.json", gamatoto_data)
    dump("stages_events.json", event_stages)
    dump("stages_ul.json", ul_chapters)
    dump("stages_aku.json", aku_stages)
    dump("stages_zl.json", zl_chapters)
    dump("stages_tower.json", tower_stages)
    dump("stages_dojo.json", dojo_stages)
    dump("stages_catalog.json", stages_catalog)
    dump("treasures.json", treasures_data)
    dump("charagroups.json", charagroups_data)
    dump("atlases.json", atlases)
    dump("anims.json", anim_catalog)
    dump("summary.json", summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
