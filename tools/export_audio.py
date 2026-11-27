#!/usr/bin/env python3
"""Convert Battle Cats LPCM .caf SFX and .ogg BGMs to cross-platform .mp3 (iOS/Safari/Chrome/Firefox).

Usage:
  python3 tools/export_audio.py --raw data/tw-15.7.0/raw --out public/assets/audio
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import os
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path


def convert_caf_to_wav(caf_path: Path, wav_path: Path) -> bool:
    blob = caf_path.read_bytes()
    if len(blob) < 16 or blob[:4] != b"caff":
        return False

    pos = 8
    sample_rate = 44100
    channels = 1
    bits_per_channel = 16
    is_little_endian = True
    fmt_id = b""
    pcm_data: bytes | None = None

    while pos + 12 <= len(blob):
        ctype = blob[pos : pos + 4]
        csize = struct.unpack(">q", blob[pos + 4 : pos + 12])[0]
        data_start = pos + 12
        data_end = len(blob) if csize < 0 else min(len(blob), data_start + csize)

        if ctype == b"desc" and data_end - data_start >= 32:
            sr, fmt_id, flags, _bpp, _fpp, ch, bpc = struct.unpack(
                ">d4sIIIII", blob[data_start : data_start + 32]
            )
            sample_rate = int(round(sr))
            channels = int(ch)
            bits_per_channel = int(bpc)
            # CAF kCAFLinearPCMFormatFlagIsLittleEndian = 1 << 1 (2)
            is_little_endian = bool(flags & 2)
        elif ctype == b"data" and data_end - data_start > 4:
            # First 4 bytes of CAF 'data' chunk are mEditCount
            pcm_data = blob[data_start + 4 : data_end]

        if csize < 0:
            break
        pos = data_end

    if fmt_id != b"lpcm" or not pcm_data or bits_per_channel not in (8, 16, 24):
        return False

    # WAV requires little-endian PCM
    if bits_per_channel == 16 and not is_little_endian:
        swapped = bytearray(pcm_data)
        swapped[0::2], swapped[1::2] = pcm_data[1::2], pcm_data[0::2]
        pcm_data = bytes(swapped)

    wav_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(bits_per_channel // 8)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_data)
    return True


def transcode_to_mp3(src_path: Path, dest_path: Path, bitrate: str) -> bool:
    tmp_path = dest_path.with_suffix(".mp3.tmp")
    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(src_path),
        "-vn",
        "-c:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        "-f",
        "mp3",
        str(tmp_path),
    ]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if res.returncode != 0 or not tmp_path.exists() or tmp_path.stat().st_size == 0:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        return False
    tmp_path.replace(dest_path)
    return True


def export_all_audio(
    raw: Path,
    out_dir: Path,
    *,
    format_mode: str = "mp3",
    bgm_bitrate: str = "96k",
    sfx_bitrate: str = "64k",
    keep_legacy: bool = False,
    force: bool = False,
    workers: int | None = None,
) -> dict[str, int]:
    out_dir.mkdir(parents=True, exist_ok=True)
    sources = [raw / "Server" / "Audio", raw / "BaseAssets"]

    use_mp3 = format_mode == "mp3" and shutil.which("ffmpeg") is not None
    if format_mode == "mp3" and not use_mp3:
        raise RuntimeError("ffmpeg not found in PATH; install ffmpeg or pass --format legacy")

    tasks: list[tuple[str, str, Path]] = []
    seen_ids: set[tuple[str, str]] = set()
    for src_dir in sources:
        if not src_dir.exists():
            continue
        for f in sorted(src_dir.iterdir()):
            if not f.is_file():
                continue
            stem = f.stem
            if stem.startswith("snd") and stem[3:].isdigit():
                norm_id = stem[3:].zfill(3)
            elif stem.isdigit():
                norm_id = stem.zfill(3)
            else:
                continue
            ext = f.suffix.lower()
            if ext not in (".ogg", ".caf"):
                continue
            key = (ext, norm_id)
            if key in seen_ids:
                continue
            seen_ids.add(key)
            tasks.append((ext, norm_id, f))

    stats = {
        "bgm_mp3": 0,
        "sfx_mp3": 0,
        "ogg": 0,
        "wav_from_caf": 0,
        "failed": 0,
        "legacy_removed": 0,
    }

    def process_one(item: tuple[str, str, Path]) -> tuple[str, bool]:
        ext, norm_id, src = item
        if use_mp3:
            dest = out_dir / f"{norm_id}.mp3"
            if not force and dest.exists() and dest.stat().st_size > 128:
                return ("bgm_mp3" if ext == ".ogg" else "sfx_mp3", True)
            if ext == ".ogg":
                ok = transcode_to_mp3(src, dest, bgm_bitrate)
                return ("bgm_mp3", ok)
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                tmp_wav = Path(tf.name)
            try:
                if not convert_caf_to_wav(src, tmp_wav):
                    return ("sfx_mp3", False)
                ok = transcode_to_mp3(tmp_wav, dest, sfx_bitrate)
                return ("sfx_mp3", ok)
            finally:
                tmp_wav.unlink(missing_ok=True)
        else:
            if ext == ".ogg":
                dest = out_dir / f"{norm_id}.ogg"
                if not dest.exists() or dest.stat().st_size != src.stat().st_size:
                    shutil.copy2(src, dest)
                return ("ogg", True)
            dest = out_dir / f"{norm_id}.wav"
            if dest.exists() and dest.stat().st_size > 44:
                return ("wav_from_caf", True)
            return ("wav_from_caf", convert_caf_to_wav(src, dest))

    max_workers = workers or max(2, min(8, (os.cpu_count() or 4)))
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futs = [pool.submit(process_one, t) for t in tasks]
        for fut in as_completed(futs):
            kind, ok = fut.result()
            if ok:
                stats[kind] += 1
            else:
                stats["failed"] += 1

    if use_mp3 and not keep_legacy:
        for legacy in list(out_dir.glob("*.ogg")) + list(out_dir.glob("*.wav")):
            mp3_sibling = legacy.with_suffix(".mp3")
            if mp3_sibling.exists() and mp3_sibling.stat().st_size > 128:
                legacy.unlink(missing_ok=True)
                stats["legacy_removed"] += 1

    return stats


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--format", choices=["mp3", "legacy"], default="mp3")
    ap.add_argument("--bgm-bitrate", default="96k")
    ap.add_argument("--sfx-bitrate", default="64k")
    ap.add_argument("--keep-legacy", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--workers", type=int, default=0)
    args = ap.parse_args()
    stats = export_all_audio(
        Path(args.raw),
        Path(args.out),
        format_mode=args.format,
        bgm_bitrate=args.bgm_bitrate,
        sfx_bitrate=args.sfx_bitrate,
        keep_legacy=args.keep_legacy,
        force=args.force,
        workers=args.workers or None,
    )
    print("Audio export:", stats)


if __name__ == "__main__":
    main()
