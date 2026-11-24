#!/usr/bin/env python3
"""Convert Battle Cats LPCM .caf SFX to browser-native .wav and export .ogg BGMs.

Usage:
  python3 tools/export_audio.py --raw data/tw-15.7.0/raw --out public/assets/audio
"""
from __future__ import annotations

import argparse
import shutil
import struct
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


def export_all_audio(raw: Path, out_dir: Path) -> dict[str, int]:
    out_dir.mkdir(parents=True, exist_ok=True)
    sources = [raw / "Server" / "Audio", raw / "BaseAssets"]

    caf_ok = 0
    caf_fail = 0
    ogg_ok = 0

    seen_names: set[str] = set()
    for src_dir in sources:
        if not src_dir.exists():
            continue
        for f in sorted(src_dir.iterdir()):
            if not f.is_file():
                continue
            name = f.name
            # Normalize sndXXX.ogg / sndXXX.caf -> XXX.ogg / XXX.wav
            stem = f.stem
            if stem.startswith("snd") and stem[3:].isdigit():
                norm_id = stem[3:].zfill(3)
            elif stem.isdigit():
                norm_id = stem.zfill(3)
            else:
                continue

            ext = f.suffix.lower()
            if ext == ".ogg":
                target_name = f"{norm_id}.ogg"
                if target_name in seen_names:
                    continue
                seen_names.add(target_name)
                dest = out_dir / target_name
                if not dest.exists() or dest.stat().st_size != f.stat().st_size:
                    shutil.copy2(f, dest)
                ogg_ok += 1
            elif ext == ".caf":
                target_name = f"{norm_id}.wav"
                if target_name in seen_names:
                    continue
                seen_names.add(target_name)
                dest = out_dir / target_name
                if dest.exists() and dest.stat().st_size > 44:
                    caf_ok += 1
                    continue
                if convert_caf_to_wav(f, dest):
                    caf_ok += 1
                else:
                    caf_fail += 1

    return {"ogg": ogg_ok, "wav_from_caf": caf_ok, "caf_failed": caf_fail}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    stats = export_all_audio(Path(args.raw), Path(args.out))
    print("Audio export:", stats)


if __name__ == "__main__":
    main()
