#!/usr/bin/env python3
"""Extract Battle Cats XAPK/APK game packs with tbcml.

Usage:
  python3 tools/extract_apk.py --apk /tmp/bc_tw_15.7.0.xapk --version 15.7.0 --cc TW --out data/tw-15.7.0
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import shutil
import zipfile
from pathlib import Path, PurePosixPath

from tbcml.core import CountryCode, Data, GameVersion, PackFile

PACKS = [
    "DataLocal",
    "MapLocal",
    "UnitLocal",
    "resLocal",
    "ImageLocal",
    "ImageDataLocal",
    "DownloadLocal",
    "NumberLocal",
]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def find_install_apk(zf: zipfile.ZipFile) -> str:
    apks = [n for n in zf.namelist() if n.endswith(".apk")]
    if not apks:
        raise SystemExit("No APK entries found in archive")
    for name in apks:
        if "InstallPack" in name:
            return name
    return max(apks, key=lambda n: zf.getinfo(n).file_size)


def read_manifest(zf: zipfile.ZipFile) -> dict:
    if "manifest.json" not in zf.namelist():
        return {}
    try:
        return json.loads(zf.read("manifest.json").decode("utf-8-sig"))
    except Exception:
        return {}


def safe_name(name: str) -> Path | None:
    p = PurePosixPath(name.replace("\\", "/"))
    if p.is_absolute() or ".." in p.parts or not p.parts:
        return None
    return Path(*p.parts)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apk", required=True, help="XAPK or APK file")
    ap.add_argument("--version", required=True, help="game version, e.g. 15.7.0")
    ap.add_argument("--cc", default="TW", choices=["TW", "JP", "EN", "KR"])
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    src = Path(args.apk)
    out = Path(args.out)
    raw = out / "raw"
    native = out / "native"
    raw.mkdir(parents=True, exist_ok=True)
    native.mkdir(parents=True, exist_ok=True)

    gv = GameVersion.from_string(args.version)
    cc = getattr(CountryCode, args.cc)

    with zipfile.ZipFile(src) as outer:
        manifest = read_manifest(outer)
        install_name = find_install_apk(outer)
        install_bytes = outer.read(install_name)

    counts: dict[str, int] = {}
    with zipfile.ZipFile(io.BytesIO(install_bytes)) as zf:
        names = set(zf.namelist())
        for pack in PACKS:
            list_name = f"assets/{pack}.list"
            pack_name = f"assets/{pack}.pack"
            if list_name not in names or pack_name not in names:
                print(f"skip {pack}: not found")
                continue
            print(f"decrypt {pack} ...", flush=True)
            pf = PackFile.from_pack_file(
                Data(zf.read(list_name)),
                Data(zf.read(pack_name)),
                cc,
                pack,
                gv,
            )
            if pf is None:
                print(f"skip {pack}: decrypt failed")
                continue
            count = 0
            for f in pf.get_files():
                rel = safe_name(f.file_name)
                if rel is None:
                    continue
                dest = raw / pack / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(f.dec_data.to_bytes())
                count += 1
            counts[pack] = count
            print(f"  {pack}: {count} files")

        # Base APK assets: sounds, HTML, config, store/legal images, etc.
        base_dir = raw / "BaseAssets"
        base_count = 0
        for name in zf.namelist():
            if not name.startswith("assets/"):
                continue
            rel_name = name[len("assets/") :]
            if rel_name.endswith((".pack", ".list")) or not rel_name:
                continue
            rel = safe_name(rel_name)
            if rel is None:
                continue
            dest = base_dir / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(zf.read(name))
            base_count += 1
        counts["BaseAssets"] = base_count
        print(f"  BaseAssets: {base_count} files")

    # Native library lives in the config.arm64_v8a split, not InstallPack.
    with zipfile.ZipFile(src) as outer:
        for apk_name in outer.namelist():
            if not apk_name.endswith(".apk"):
                continue
            with zipfile.ZipFile(io.BytesIO(outer.read(apk_name))) as af:
                for name in af.namelist():
                    if name.endswith("lib/arm64-v8a/libnative-lib.so"):
                        dest = native / "libnative-lib.so"
                        dest.write_bytes(af.read(name))
                        print(f"native: {dest} ({dest.stat().st_size} bytes)")
                        break

    info = {
        "source": str(src),
        "sha256": sha256(src),
        "package": manifest.get("package_name") or manifest.get("package"),
        "version_name": manifest.get("version_name") or args.version,
        "version_code": manifest.get("version_code"),
        "region": args.cc,
        "packs": counts,
    }
    (out / "manifest.json").write_text(
        json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(info, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
