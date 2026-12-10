#!/usr/bin/env python3
"""Patch single facts of existing records in kb/ix/top.bin from knowledge/fix_bits.tsv (idempotent).

  python3 knowledge/fix_bits.py            (from games/riddlex)
"""
import json
import mmap
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
KB = HERE.parent / "kb"
VAL = {"yes": 2, "no": 1, "unknown": 0}


def main():
    manifest = json.loads((KB / "manifest.json").read_text(encoding="utf-8"))
    qindex = {q["id"]: i for i, q in enumerate(manifest["questions"])}
    want = {}
    for raw in (HERE / "fix_bits.tsv").read_text(encoding="utf-8").splitlines():
        if not raw.strip() or raw.startswith("#"):
            continue
        ident, spec = raw.split("|")
        want[ident.strip()] = {k: VAL[v] for k, v in (p.split("=") for p in spec.split(","))}
    top = KB / "ix" / "top.bin"
    data = bytearray(top.read_bytes())
    version, width, count = struct.unpack_from("<HHI", data, 4)
    off, changed, seen = 12, 0, set()
    for _ in range(count):
        (number,) = struct.unpack_from("<I", data, off); off += 4
        if number:
            ident = f"Q{number}"
        else:
            n = data[off]; ident = bytes(data[off + 1:off + 1 + n]).decode("utf-8"); off += 1 + n
        pop, flags = struct.unpack_from("<HB", data, off); off += 3
        (n,) = struct.unpack_from("<H", data, off); off += 2 + n
        (n,) = struct.unpack_from("<H", data, off); off += 2 + n
        if ident in want:
            seen.add(ident)
            for q, v in want[ident].items():
                qi = qindex[q]
                at, shift = off + (qi >> 2), (qi & 3) << 1
                new = (data[at] & ~(3 << shift)) | (v << shift)
                if new != data[at]:
                    data[at] = new; changed += 1
        off += width
        if flags & 2:
            for _ in range(2):
                (n,) = struct.unpack_from("<H", data, off); off += 2 + n
    top.write_bytes(data)
    print(f"fix_bits: {changed} facts changed, {len(seen)}/{len(want)} records found")
    for miss in sorted(set(want) - seen):
        print("not found:", miss)


if __name__ == "__main__":
    main()
