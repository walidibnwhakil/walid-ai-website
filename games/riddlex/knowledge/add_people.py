#!/usr/bin/env python3
"""Append hand-checked famous people that the harvest missed to kb/ix/top.bin.

  python3 knowledge/add_people.py            (from games/riddlex)

Idempotent: ids already in top.bin are skipped. Updates kb/index.json and kb/manifest.json.
"""
import json
import struct
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "ext"))
import ext_lib as L           # noqa: E402
import importlib.util         # noqa: E402


def _load(name):   # knowledge/curated.py and knowledge/ext/curated.py share a name
    spec = importlib.util.spec_from_file_location("kn_" + name, HERE / (name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    sys.modules["kn_" + name] = mod
    spec.loader.exec_module(mod)
    return mod


_kc = _load("curated")
person = _kc.person
sys.modules["curated"] = _kc      # pack.py does "from curated import curated_entities"
_pk = _load("pack")
attr_bytes, bounded_utf8 = _pk.attr_bytes, _pk.bounded_utf8

KB = HERE.parent / "kb"


def parse():
    rows = []
    for raw in (HERE / "missing_people.tsv").read_text(encoding="utf-8").splitlines():
        if not raw.strip() or raw.startswith("#"):
            continue
        f = raw.split("|")
        f += [""] * (12 - len(f))
        qid, en, bn, pop, year, country, gender, alive, jobs, yes, no, aliases = f[:12]
        rec = person(qid, en, bn, int(pop), year=int(year), country=None if country == "-" else country, gender=gender,
                     jobs=tuple(j for j in jobs.split(",") if j), alive=(alive == "y"),
                     extra_yes=tuple(x for x in yes.split(",") if x), extra_no=tuple(x for x in no.split(",") if x),
                     aliases=tuple(a for a in aliases.split(",") if a))
        if country == "-":   # country not among the game's 24: leave nationality Unknown instead of "not from any of them"
            rec["no"] = [x for x in rec["no"] if x not in _kc.COUNTRIES]
        rows.append(rec)
    return rows


def main():
    manifest = json.loads((KB / "manifest.json").read_text(encoding="utf-8"))
    index = json.loads((KB / "index.json").read_text(encoding="utf-8"))
    qindex = {q["id"]: i for i, q in enumerate(manifest["questions"])}
    top = KB / "ix" / "top.bin"
    data = bytearray(top.read_bytes())
    version, width, count = struct.unpack_from("<HHI", data, 4)
    existing = {r["id"] for r in L.iter_main_shard(top)}
    added = 0
    for rec in parse():
        if rec["id"] in existing:
            continue
        ident = bounded_utf8(rec["id"], 200)
        en, bn = bounded_utf8(rec["en"], 500), bounded_utf8(rec["bn"], 500)
        data += struct.pack("<I", 0) + struct.pack("<B", len(ident)) + ident
        data += struct.pack("<HB", min(65535, rec["pop"]), 0)
        data += struct.pack("<H", len(en)) + en + struct.pack("<H", len(bn)) + bn
        data += attr_bytes(rec, qindex, width)
        if rec["aliases"]:
            manifest["aliases"][rec["id"]] = rec["aliases"]
        added += 1
    struct.pack_into("<I", data, 8, count + added)
    top.write_bytes(data)
    index["topCount"] = count + added
    index["topBytes"] = len(data)
    (KB / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    if added:
        manifest["total"] += added
        manifest["counts"]["real"] += added
    (KB / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    print(f"added {added} people to ix/top.bin (now {count + added})")


if __name__ == "__main__":
    main()
