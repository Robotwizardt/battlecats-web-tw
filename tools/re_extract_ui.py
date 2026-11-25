#!/usr/bin/env python3
"""Reverse-engineer exact UI layout constants, texture bindings, and scene geometry
directly from PONOS TW 15.7.0 ARM64 native binary (libnative-lib.so).

Parses ELF64 sections, C++ Itanium RTTI vtables, ARM64 ADRP+ADD string xrefs,
and ARM64 immediate/float arguments (MOVZ/MOVN/MOVK/FMOV/LDR-literal) around draw calls.
"""
from __future__ import annotations

import math
import re
import struct
from pathlib import Path

SO_PATH = Path("data/tw-15.7.0/native/libnative-lib.so")


class Elf64:
    def __init__(self, path: Path) -> None:
        self.data = path.read_bytes()
        assert self.data[:4] == b"\x7fELF" and self.data[4] == 2, "Not ELF64"
        (
            e_shoff,
            e_flags,
            e_ehsize,
            e_phentsize,
            e_phnum,
            e_shentsize,
            e_shnum,
            e_shstrndx,
        ) = struct.unpack_from("<QIHHHHHH", self.data, 40)
        self.sections: dict[str, dict] = {}
        shstr_off = struct.unpack_from("<Q", self.data, e_shoff + e_shstrndx * e_shentsize + 24)[0]
        for i in range(e_shnum):
            base = e_shoff + i * e_shentsize
            sh_name, sh_type, sh_flags, sh_addr, sh_offset, sh_size = struct.unpack_from("<IIQQQQ", self.data, base)
            end = self.data.index(b"\x00", shstr_off + sh_name)
            name = self.data[shstr_off + sh_name : end].decode("ascii", "ignore")
            self.sections[name] = {
                "name": name,
                "addr": sh_addr,
                "offset": sh_offset,
                "size": sh_size,
            }

    def va_to_off(self, va: int) -> int | None:
        for s in self.sections.values():
            if s["addr"] and s["addr"] <= va < s["addr"] + s["size"]:
                return s["offset"] + (va - s["addr"])
        return None

    def off_to_va(self, off: int) -> int | None:
        for s in self.sections.values():
            if s["addr"] and s["offset"] <= off < s["offset"] + s["size"]:
                return s["addr"] + (off - s["offset"])
        return None

    def read_u64(self, va: int) -> int | None:
        off = self.va_to_off(va)
        if off is None or off + 8 > len(self.data):
            return None
        return struct.unpack_from("<Q", self.data, off)[0]

    def read_f32(self, va: int) -> float | None:
        off = self.va_to_off(va)
        if off is None or off + 4 > len(self.data):
            return None
        return struct.unpack_from("<f", self.data, off)[0]

    def read_cstr(self, va: int, max_len: int = 128) -> str | None:
        off = self.va_to_off(va)
        if off is None:
            return None
        try:
            end = self.data.index(b"\x00", off, min(len(self.data), off + max_len))
        except ValueError:
            return None
        return self.data[off:end].decode("ascii", "ignore")


def decode_fmov_imm8_sp(imm8: int) -> float:
    """Decode ARM64 FMOV Sd, #imm8 (8-bit floating-point immediate)."""
    sign = -1.0 if (imm8 >> 7) & 1 else 1.0
    exp_bits = (imm8 >> 4) & 7
    exp = ((exp_bits ^ 4) - 4) if exp_bits >= 4 else (exp_bits + 1)
    # Standard ARMv8 FP8: a=bit7, b=bit6, cdefgh=bits5..0 -> exp = (not b)<<2 | (b repeated)...
    b = (imm8 >> 6) & 1
    c = (imm8 >> 5) & 1
    d = (imm8 >> 4) & 1
    efgh = imm8 & 0xF
    e = ((1 - b) << 7) | (b * 0x7C) | (c << 1) | d
    bits = ((imm8 >> 7) << 31) | (e << 23) | (efgh << 19)
    return struct.unpack("<f", struct.pack("<I", bits))[0]


def sign_ext(val: int, bits: int) -> int:
    if val & (1 << (bits - 1)):
        return val - (1 << bits)
    return val


def scan_adrp_xrefs(elf: Elf64, target_vas: set[int]) -> dict[int, list[int]]:
    """Scan ARM64 .text for ADRP + ADD/LDR instructions resolving any VA in target_vas."""
    text = elf.sections[".text"]
    t_off = text["offset"]
    t_va = text["addr"]
    t_size = text["size"]
    data = elf.data

    target_pages = {va & ~0xFFF for va in target_vas}
    hits: dict[int, list[int]] = {va: [] for va in target_vas}

    # Track recent ADRP per register (0..30)
    reg_page: dict[int, tuple[int, int]] = {}  # rd -> (pc, page_va)
    for rel in range(0, t_size, 4):
        insn = struct.unpack_from("<I", data, t_off + rel)[0]
        pc = t_va + rel
        # ADRP: op=1 (bit31), bits 28..24 = 10000 -> (insn & 0x9F000000) == 0x90000000
        if (insn & 0x9F000000) == 0x90000000:
            rd = insn & 0x1F
            immlo = (insn >> 29) & 0x3
            immhi = (insn >> 5) & 0x7FFFF
            imm = sign_ext((immhi << 2) | immlo, 21) << 12
            page = (pc & ~0xFFF) + imm
            if page in target_pages:
                reg_page[rd] = (pc, page)
            else:
                reg_page.pop(rd, None)
        # ADD (imm, 64-bit): (insn & 0xFFC00000) == 0x91000000
        elif (insn & 0xFFC00000) == 0x91000000:
            rn = (insn >> 5) & 0x1F
            if rn in reg_page:
                adrp_pc, page = reg_page[rn]
                if pc - adrp_pc <= 48:
                    imm12 = (insn >> 10) & 0xFFF
                    shift = (insn >> 22) & 0x3
                    va = page + (imm12 << (12 if shift == 1 else 0))
                    if va in hits:
                        hits[va].append(pc)
    return hits


def find_func_start(elf: Elf64, pc: int) -> int:
    """Walk backwards to find function prologue (STP x29, x30 / SUB sp, sp, #imm)."""
    text = elf.sections[".text"]
    t_off, t_va = text["offset"], text["addr"]
    cur = pc
    for _ in range(1200):
        if cur <= t_va:
            return t_va
        insn = struct.unpack_from("<I", elf.data, t_off + (cur - t_va))[0]
        # SUB sp, sp, #imm (0xD10003FF mask on Rd=31,Rn=31) or STP ..., [sp, #-imm]! (pre-index)
        if (insn & 0xFFC003FF) == 0xD10003FF:
            return cur
        if (insn & 0xFFC003E0) == 0xA98003E0:  # STP ..., [sp, #simm7]!
            return cur
        cur -= 4
    return max(t_va, pc - 256)


def disassemble_window(elf: Elf64, start_va: int, count: int = 80) -> list[str]:
    """Decode key ARM64 instructions (ADRP, ADD, MOVZ/MOVK/MOVN, FMOV, LDR literal, BL) for layout constants."""
    text = elf.sections[".text"]
    t_off, t_va = text["offset"], text["addr"]
    out: list[str] = []
    reg_page: dict[int, int] = {}
    reg_int: dict[int, int] = {}
    freg: dict[int, float] = {}

    for i in range(count):
        pc = start_va + i * 4
        if pc < t_va or pc + 4 > t_va + text["size"]:
            break
        insn = struct.unpack_from("<I", elf.data, t_off + (pc - t_va))[0]
        rd = insn & 0x1F
        rn = (insn >> 5) & 0x1F
        desc = ""
        if (insn & 0x9F000000) == 0x90000000:  # ADRP
            immlo = (insn >> 29) & 0x3
            immhi = (insn >> 5) & 0x7FFFF
            page = (pc & ~0xFFF) + (sign_ext((immhi << 2) | immlo, 21) << 12)
            reg_page[rd] = page
            desc = f"ADRP x{rd}, 0x{page:x}"
        elif (insn & 0xFFC00000) == 0x91000000:  # ADD imm64
            imm12 = (insn >> 10) & 0xFFF
            if rn in reg_page:
                va = reg_page[rn] + imm12
                s = elf.read_cstr(va)
                if s and len(s) >= 2 and all(32 <= ord(c) < 127 for c in s[:16]):
                    desc = f"ADD x{rd}, x{rn}, #0x{imm12:x}  ; -> \"{s[:48]}\""
                else:
                    desc = f"ADD x{rd}, x{rn}, #0x{imm12:x}  ; va=0x{va:x}"
        elif (insn & 0x7F800000) == 0x52800000:  # MOVZ (32/64)
            hw = (insn >> 21) & 3
            imm16 = (insn >> 5) & 0xFFFF
            val = imm16 << (hw * 16)
            reg_int[rd] = val
            desc = f"MOVZ w{rd}, #{val}"
        elif (insn & 0x7F800000) == 0x72800000:  # MOVK (32/64)
            hw = (insn >> 21) & 3
            imm16 = (insn >> 5) & 0xFFFF
            prev = reg_int.get(rd, 0) & ~(0xFFFF << (hw * 16))
            val = prev | (imm16 << (hw * 16))
            reg_int[rd] = val
            fval = struct.unpack("<f", struct.pack("<I", val & 0xFFFFFFFF))[0]
            fnote = f" (f32={fval:.2f})" if 0.01 <= abs(fval) <= 10000 else ""
            desc = f"MOVK w{rd}, #0x{imm16:x}, lsl #{hw*16}  ; =0x{val:x} ({val}){fnote}"
        elif (insn & 0xFFE01FE0) == 0x1E201000:  # FMOV Sd, #imm8
            imm8 = (insn >> 13) & 0xFF
            fv = decode_fmov_imm8_sp(imm8)
            freg[rd] = fv
            desc = f"FMOV s{rd}, #{fv:g}"
        elif (insn & 0xFF000000) == 0x1C000000:  # LDR Sd, literal
            imm19 = sign_ext((insn >> 5) & 0x7FFFF, 19)
            va = pc + (imm19 << 2)
            fv = elf.read_f32(va)
            if fv is not None:
                freg[rd] = fv
                desc = f"LDR s{rd}, [0x{va:x}]  ; = {fv:g}"
        elif (insn & 0xFF000000) == 0x5C000000:  # LDR Dd, literal
            imm19 = sign_ext((insn >> 5) & 0x7FFFF, 19)
            va = pc + (imm19 << 2)
            off = elf.va_to_off(va)
            if off is not None and off + 8 <= len(elf.data):
                dv = struct.unpack_from("<d", elf.data, off)[0]
                desc = f"LDR d{rd}, [0x{va:x}]  ; = {dv:g}"
        elif (insn & 0xFFC00000) == 0xBD400000:  # LDR Sd, [Xn, #uimm12*4]
            imm12 = ((insn >> 10) & 0xFFF) * 4
            if rn in reg_page:
                va = reg_page[rn] + imm12
                fv = elf.read_f32(va)
                if fv is not None and math.isfinite(fv):
                    freg[rd] = fv
                    desc = f"LDR s{rd}, [x{rn}, #0x{imm12:x}]  ; = {fv:g}"
        elif (insn & 0xFC000000) == 0x94000000:  # BL
            imm26 = sign_ext(insn & 0x3FFFFFF, 26)
            tgt = pc + (imm26 << 2)
            # summarize active small int/float args w0..w7, s0..s7
            args = []
            for r in range(8):
                if r in reg_int and reg_int[r] <= 2000:
                    args.append(f"w{r}={reg_int[r]}")
            for r in range(8):
                if r in freg and abs(freg[r]) <= 4000:
                    args.append(f"s{r}={freg[r]:g}")
            desc = f"BL 0x{tgt:x}  ; args=[{', '.join(args)}]"
        elif insn == 0xD65F03C0:
            desc = "RET"
        if desc:
            out.append(f"  0x{pc:07x}: {desc}")
            if desc == "RET" and i > 10:
                break
    return out


def main() -> None:
    elf = Elf64(SO_PATH)
    print("=== ELF64 Sections ===")
    for k in (".text", ".rodata", ".data.rel.ro", ".data"):
        if k in elf.sections:
            s = elf.sections[k]
            print(f"  {k:14s}: va=0x{s['addr']:x} off=0x{s['offset']:x} size={s['size']:,}")

    # Find VAs of key UI texture strings in .rodata
    ro = elf.sections[".rodata"]
    ro_bytes = elf.data[ro["offset"] : ro["offset"] + ro["size"]]
    wanted = [
        "img001.png", "img002.png", "img006.png", "img007.png", "img007_000.png",
        "img008.png", "img009.png", "img009_3.imgcut", "img010.png",
        "img011_00_chapter_button.png", "img011_logo.png", "img012.png",
        "img015.png", "img018.png", "img022.png", "img023.png", "img029.png", "img031.png",
    ]
    str_vas: dict[str, int] = {}
    for w in wanted:
        needle = b"\x00" + w.encode("ascii") + b"\x00"
        idx = ro_bytes.find(needle)
        if idx != -1:
            str_vas[w] = ro["addr"] + idx + 1
    print(f"\nFound {len(str_vas)}/{len(wanted)} target UI strings in .rodata")

    xrefs = scan_adrp_xrefs(elf, set(str_vas.values()))
    for w, va in str_vas.items():
        pcs = xrefs.get(va, [])
        print(f"  {w:30s} @ 0x{va:07x} -> {len(pcs)} xrefs: {[hex(p) for p in pcs[:4]]}")

    # Also find TextureContext RTTI vtables!
    print("\n=== TextureContext RTTI & Vtables ===")
    dr = elf.sections[".data.rel.ro"]
    dr_off, dr_va, dr_size = dr["offset"], dr["addr"], dr["size"]
    ctx_names = [
        "TitleTextureContext",
        "MainMenuSelectTextureContext",
        "MapTextureContext",
        "PowerUpTextureContext",
        "BattleTextureContext",
        "TreasureTextureContext",
        "ItemShopTextureContext",
    ]
    for cname in ctx_names:
        mangled = f"{len(cname)}{cname}".encode("ascii")
        idx = ro_bytes.find(b"\x00" + mangled + b"\x00")
        if idx == -1:
            continue
        name_va = ro["addr"] + idx + 1
        # Find typeinfo pointing to name_va in .data.rel.ro (typeinfo = [vtable_for_class_type_info, name_va, ...])
        packed_name = struct.pack("<Q", name_va)
        ti_pos = elf.data.find(packed_name, dr_off, dr_off + dr_size)
        if ti_pos == -1:
            continue
        ti_va = dr_va + (ti_pos - dr_off) - 8
        # Find vtable pointing to ti_va
        packed_ti = struct.pack("<Q", ti_va)
        vt_pos = elf.data.find(packed_ti, dr_off, dr_off + dr_size)
        if vt_pos == -1:
            continue
        vt_va = dr_va + (vt_pos - dr_off) + 8
        fns = [elf.read_u64(vt_va + j * 8) for j in range(6)]
        print(f"  {cname:30s}: ti=0x{ti_va:x} vtable=0x{vt_va:x} fns={[hex(f) for f in fns if f]}")

    # Inspect disassembly around img008.png (wooden top bar), img010.png (base menu), img011_00_chapter_button.png, img002.png (battle HUD)
    for key in ("img008.png", "img010.png", "img011_00_chapter_button.png", "img002.png"):
        va = str_vas.get(key)
        if not va or not xrefs.get(va):
            continue
        pc = xrefs[va][0]
        fstart = find_func_start(elf, pc)
        print(f"\n=== Disassembly near {key} xref 0x{pc:x} (func ~0x{fstart:x}) ===")
        for line in disassemble_window(elf, max(fstart, pc - 64), 70):
            print(line)


if __name__ == "__main__":
    main()
