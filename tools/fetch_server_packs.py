#!/usr/bin/env python3
"""Download and decrypt Battle Cats server packs listed in BaseAssets/download_*.tsv.

Usage:
  python3 tools/fetch_server_packs.py --data data/tw-15.7.0 --version 15.7.0 --cc TW --all
  python3 tools/fetch_server_packs.py --data data/tw-15.7.0 --version 15.7.0 --cc TW --indices 0,1,2,3,29,34
"""
from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import struct
import time
import zipfile
from pathlib import Path, PurePosixPath

import requests
from tbcml.core import CountryCode, Data, GameVersion, PackFile
from tbcml.core.server_handler import CloudFront

VERSION_TABLE_NEEDLES: dict[str, tuple[int, int, int, int]] = {
    "JP": (5, 5, 5, 7000000),
    "EN": (3, 2, 2, 6100000),
    "KR": (3, 2, 1, 6100000),
    "TW": (2, 3, 1, 6100000),
}

CORE_INDICES = [0, 1, 2, 3, 29, 34]


def safe_name(name: str) -> Path | None:
    p = PurePosixPath(name.replace("\\", "/"))
    if p.is_absolute() or ".." in p.parts or not p.parts:
        return None
    return Path(*p.parts)


def read_version_table(libnative: Path, cc: str, count: int) -> list[int]:
    needle_vals = VERSION_TABLE_NEEDLES[cc]
    needle = struct.pack("<4i", *needle_vals)
    blob = libnative.read_bytes()
    idx = blob.find(needle)
    if idx == -1:
        raise RuntimeError(f"Could not find {cc} download version table in {libnative}")
    return list(struct.unpack_from(f"<{count}i", blob, idx))


def build_url(cc_enum: CountryCode, index: int, game_version: int) -> str:
    project_name = f"battlecats{cc_enum.get_patching_code()}"
    if game_version < 1_000_000:
        str_code = f"{project_name}_{game_version}_{index}"
    else:
        str_code = f"{project_name}_{game_version // 100:06d}_{index:02d}_{game_version % 100:02d}"
    return f"https://nyanko-assets.ponosgames.com/iphone/{project_name}/download/{str_code}.zip"


def parse_tsv_hashes(tsv_path: Path) -> dict[str, tuple[int, str]]:
    expected: dict[str, tuple[int, str]] = {}
    for line in tsv_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        name = parts[0].strip().lstrip("\ufeff")
        if not name or name.isdigit():
            continue
        try:
            size = int(parts[1].strip())
        except ValueError:
            size = -1
        md5 = parts[2].strip().lower()
        expected[name] = (size, md5)
    return expected


def download_zip(url: str, dest: Path, force: bool = False) -> Path:
    if dest.exists() and not force and zipfile.is_zipfile(dest):
        return dest

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(".zip.part")
    cf = CloudFront()
    last_err: Exception | None = None

    for attempt in range(1, 4):
        try:
            signed_cookie = cf.generate_signed_cookie("https://nyanko-assets.ponosgames.com/*")
            headers = {
                "accept-encoding": "gzip",
                "connection": "keep-alive",
                "cookie": signed_cookie,
                "user-agent": "Dalvik/2.1.0 (Linux; U; Android 9; Pixel 2 Build/PQ3A.190801.002)",
            }
            with requests.get(url, headers=headers, stream=True, timeout=(15, 120)) as resp:
                resp.raise_for_status()
                with tmp.open("wb") as f:
                    for chunk in resp.iter_content(chunk_size=1024 * 256):
                        if chunk:
                            f.write(chunk)
            if not zipfile.is_zipfile(tmp):
                raise ValueError(f"Downloaded file is not a valid zip: {url}")
            tmp.replace(dest)
            return dest
        except Exception as exc:
            last_err = exc
            if tmp.exists():
                tmp.unlink()
            time.sleep(1.5 * attempt)

    raise RuntimeError(f"Failed to download {url}: {last_err}")


def classify_server_pack(pack_stem: str) -> str:
    lower = pack_stem.lower()
    if "imagedataserver" in lower:
        return "ImageDataServer"
    if "imageserver" in lower:
        return "ImageServer"
    if "numberserver" in lower:
        return "NumberServer"
    if "unitserver" in lower:
        return "UnitServer"
    if "mapserver" in lower:
        return "MapServer"
    return pack_stem


def process_index(
    index: int,
    url: str,
    tsv_path: Path,
    zips_dir: Path,
    server_raw_dir: Path,
    cc_enum: CountryCode,
    gv: GameVersion,
    force: bool = False,
) -> dict:
    expected = parse_tsv_hashes(tsv_path)
    zip_path = zips_dir / f"download_{index:02d}.zip"
    t0 = time.time()
    download_zip(url, zip_path, force=force)
    dl_sec = time.time() - t0

    entries: dict[str, bytes] = {}
    with zipfile.ZipFile(zip_path) as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            name = Path(info.filename).name
            entries[name] = zf.read(info.filename)

    # Verify MD5 against TSV where available
    md5_mismatches: list[str] = []
    for name, (_, exp_md5) in expected.items():
        if name in entries and exp_md5:
            got = hashlib.md5(entries[name]).hexdigest().lower()
            if got != exp_md5:
                md5_mismatches.append(f"{name} (exp {exp_md5}, got {got})")

    extracted_files = 0
    packs_done: dict[str, int] = {}

    # Decrypt .pack + .list pairs
    pack_stems = sorted(
        {name[:-5] for name in entries if name.endswith(".pack") and f"{name[:-5]}.list" in entries}
    )
    for stem in pack_stems:
        list_bytes = entries[f"{stem}.list"]
        pack_bytes = entries[f"{stem}.pack"]
        pf = PackFile.from_pack_file(
            Data(list_bytes),
            Data(pack_bytes),
            cc_enum,
            stem,
            gv,
        )
        if pf is None:
            raise RuntimeError(f"Failed to decrypt {stem} in download_{index:02d}")
        category = classify_server_pack(stem)
        dest_root = server_raw_dir / category
        count = 0
        for gf in pf.get_files():
            rel = safe_name(gf.file_name)
            if rel is None:
                continue
            dest = dest_root / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(gf.dec_data.to_bytes())
            count += 1
        packs_done[stem] = count
        extracted_files += count

    # Extract raw audio / non-pack assets
    audio_count = 0
    other_count = 0
    for name, blob in entries.items():
        if name.endswith((".pack", ".list")):
            continue
        rel = safe_name(name)
        if rel is None:
            continue
        if name.endswith((".ogg", ".caf", ".wav", ".mp3")):
            dest = server_raw_dir / "Audio" / rel
            audio_count += 1
        else:
            dest = server_raw_dir / "Other" / rel
            other_count += 1
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(blob)
        extracted_files += 1

    total_sec = time.time() - t0
    print(
        f"[download_{index:02d}] ok in {total_sec:.1f}s (dl {dl_sec:.1f}s) | "
        f"packs={packs_done} audio={audio_count} other={other_count}"
        + (f" | MD5_WARN={len(md5_mismatches)}" if md5_mismatches else ""),
        flush=True,
    )
    return {
        "index": index,
        "url": url,
        "zip_bytes": zip_path.stat().st_size,
        "packs": packs_done,
        "audio": audio_count,
        "other": other_count,
        "extracted_files": extracted_files,
        "md5_mismatches": md5_mismatches,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="version data dir, e.g. data/tw-15.7.0")
    ap.add_argument("--version", required=True, help="game version, e.g. 15.7.0")
    ap.add_argument("--cc", default="TW", choices=["TW", "JP", "EN", "KR"])
    ap.add_argument("--indices", default="", help="comma-separated download indices, e.g. 0,1,2,3,29,34")
    ap.add_argument("--all", action="store_true", help="download all download_*.tsv indices")
    ap.add_argument("--workers", type=int, default=4, help="parallel download workers")
    ap.add_argument("--force", action="store_true", help="re-download cached zips")
    args = ap.parse_args()

    data_dir = Path(args.data)
    base_dir = data_dir / "raw" / "BaseAssets"
    libnative = data_dir / "native" / "libnative-lib.so"
    zips_dir = data_dir / "server_zips"
    server_raw_dir = data_dir / "raw" / "Server"
    server_raw_dir.mkdir(parents=True, exist_ok=True)

    tsv_files = sorted(
        base_dir.glob("download_*.tsv"),
        key=lambda p: int(p.stem.split("_")[1]),
    )
    if not tsv_files:
        raise SystemExit(f"No download_*.tsv found in {base_dir}")

    versions = read_version_table(libnative, args.cc, len(tsv_files))
    cc_enum = getattr(CountryCode, args.cc)
    gv = GameVersion.from_string(args.version)

    if args.all:
        indices = list(range(len(tsv_files)))
    elif args.indices:
        indices = [int(x.strip()) for x in args.indices.split(",") if x.strip()]
    else:
        indices = CORE_INDICES

    print(
        f"Fetching {len(indices)} server pack(s) for {args.cc} {args.version} "
        f"using {args.workers} worker(s)...",
        flush=True,
    )

    results: list[dict] = []
    errors: list[tuple[int, str]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        fut_map = {
            pool.submit(
                process_index,
                idx,
                build_url(cc_enum, idx, versions[idx]),
                base_dir / f"download_{idx}.tsv",
                zips_dir,
                server_raw_dir,
                cc_enum,
                gv,
                args.force,
            ): idx
            for idx in indices
        }
        for fut in concurrent.futures.as_completed(fut_map):
            idx = fut_map[fut]
            try:
                results.append(fut.result())
            except Exception as exc:
                print(f"[download_{idx:02d}] ERROR: {exc}", flush=True)
                errors.append((idx, str(exc)))

    results.sort(key=lambda r: r["index"])

    # Summary per category
    category_counts = {
        d.name: sum(1 for _ in d.rglob("*") if _.is_file())
        for d in sorted(server_raw_dir.iterdir())
        if d.is_dir()
    }
    report = {
        "version": args.version,
        "region": args.cc,
        "indices_requested": indices,
        "succeeded": len(results),
        "failed": len(errors),
        "errors": errors,
        "categories": category_counts,
        "total_zip_mb": round(sum(r["zip_bytes"] for r in results) / (1024 * 1024), 2),
    }
    (data_dir / "server_manifest.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
