#!/usr/bin/env python3
"""Prepare a bounded, reproducible, evidence-backed repair of shipped records.

This does not modify production data or infer NO from an absent statement.
A reviewer may apply the generated binary copies after checking the evidence.
"""
import argparse
import collections
import datetime
import hashlib
import json
import pathlib
import re
import struct
from harvest import qlever, parse_tsv, qid_of, unquote, COUNTRIES
from harvest_objects import ROOTS

BASE = pathlib.Path(__file__).resolve().parents[1] / "kb"
ANIMAL_ROOTS = {
    "Q729": "animalia", "Q7377": "mammal", "Q5113": "bird",
    "Q152": "fish", "Q10811": "reptile", "Q1390": "insect",
    "Q10908": "amphibian", "Q1358": "arachnid", "Q25326": "mollusc",
    "Q756": "plant", "Q764": "fungus",
}
CLASSES = ("mammal", "bird", "fish", "reptile", "insect")

def unpack(path, pos):
    blob = bytearray(path.read_bytes())
    magic, version, width, count = struct.unpack_from("<4sHHI", blob)
    assert magic == b"RXKB" and version == 1 and width > 0
    cursor = 12
    rows = []
    for _ in range(count):
        number, = struct.unpack_from("<I", blob, cursor)
        cursor += 4
        if not number:
            n = blob[cursor]
            cursor += 1 + n
        pop, flags, n = struct.unpack_from("<HBH", blob, cursor)
        cursor += 5 + n
        n, = struct.unpack_from("<H", blob, cursor)
        cursor += 2 + n
        attrs = cursor
        cursor += width
        if flags & 2:
            for _ in range(2):
                n, = struct.unpack_from("<H", blob, cursor)
                cursor += 2 + n
        if number and not flags & (4 | 128):
            rows.append((f"Q{number}", pop, attrs))
    assert cursor == len(blob)
    def bit(offset, key):
        i = pos[key]
        assert i < width * 4
        return (blob[offset + i // 4] >> ((i % 4) * 2)) & 3
    return blob, rows, bit

def batches(values, n=128):
    values = sorted(set(values))
    for start in range(0, len(values), n):
        yield values[start:start+n]

def source_rows(ids, pattern, fields):
    for batch in batches(ids):
        query = "SELECT DISTINCT " + fields + " WHERE { VALUES ?item { " + " ".join("wd:" + x for x in batch) + " } " + pattern + " }"
        data = qlever(query, timeout=90)
        expected = fields.split()
        if data.decode("utf-8", "strict").splitlines()[0].split("\t") != expected:
            raise ValueError("Unexpected source response columns")
        yield from parse_tsv(data)

def digest(blob):
    return hashlib.sha256(blob).hexdigest()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=256)
    parser.add_argument("--output", type=pathlib.Path, required=True)
    args = parser.parse_args()
    assert 1 <= args.limit <= 1024
    manifest = json.loads((BASE / "manifest.json").read_text())
    pos = {q["id"]: i for i, q in enumerate(manifest["questions"])}
    names = ["ix/top.bin", "animals.bin", "objects.bin", "objects-world.bin", "objects-nature.bin"]
    data = {name: unpack(BASE / name, pos) for name in names}
    candidates = collections.defaultdict(dict)
    for name, (_, rows, bit) in data.items():
        for ident, pop, off in rows:
            category = ("character" if bit(off, "real") == 2 else
                        "animal" if bit(off, "animal") == 2 and bit(off, "fictional") != 2 else
                        "object" if bit(off, "object") == 2 else None)
            if category is None:
                continue
            if category == "character" and bit(off, "alive") != 2:
                continue
            if category == "animal" and any(bit(off, k) == 2 for k in CLASSES):
                continue
            if category == "object" and all(bit(off, k) == 2 for k in ("food","vehicle","tool","music_item","clothing","furniture")):
                continue
            candidates[category][ident] = max(pop, candidates[category].get(ident, 0))
    selected = {cat: sorted(rows, key=lambda q: (-rows[q], q))[:args.limit]
                for cat, rows in candidates.items()}
    evidence = collections.defaultdict(list)
    fixes = collections.defaultdict(dict)
    for row in source_rows(selected.get("character", []),
            "?item wdt:P31 wd:Q5 ; wdt:P570 ?death .", "?item ?death"):
        ident = qid_of(row["?item"])
        date = unquote(row["?death"])
        # Future or non-date values do not establish a death.
        match = re.match(r'^"?\+?(\d{4}-\d{2}-\d{2})(?:T|Z|"|$)', date)
        if not match:
            continue
        try:
            day = datetime.date.fromisoformat(match.group(1))
        except ValueError:
            continue
        if day > datetime.datetime.now(datetime.timezone.utc).date():
            continue
        evidence[ident].append(["P31=Q5", "P570", date])
        fixes[ident].update({"dead": 2, "alive": 1})
    country_roots = " ".join("wd:" + x for x in COUNTRIES)
    for row in source_rows(selected.get("character", []),
            "?item wdt:P31 wd:Q5 ; wdt:P27 ?root . VALUES ?root { " + country_roots + " }", "?item ?root"):
        ident, root = qid_of(row["?item"]), qid_of(row["?root"])
        if root in COUNTRIES:
            evidence[ident].append(["P31=Q5", "P27", root])
            # P27 is citizenship, not necessarily the place the player means\n            # by "from". Retain it as review evidence, not an automatic bit.
    roots = " ".join("wd:" + x for x in ANIMAL_ROOTS)
    memberships = collections.defaultdict(set)
    for row in source_rows(selected.get("animal", []),
            "?item wdt:P171* ?root . VALUES ?root { " + roots + " }", "?item ?root"):
        ident, root = qid_of(row["?item"]), qid_of(row["?root"])
        if root in ANIMAL_ROOTS:
            evidence[ident].append(["P171*", root])
            memberships[ident].add(ANIMAL_ROOTS[root])
    for ident, tags in memberships.items():
        if "animalia" not in tags or tags & {"plant", "fungus"}:
            continue
        if "bird" in tags:
            tags = tags - {"reptile"}
        known = tags.intersection(CLASSES)
        if len(known) == 1:
            kind = next(iter(known))
            # Conventional mutually exclusive classes, as in the earlier
            # source reconciliation; never infer flight or habitat.
            fixes[ident].update({k: 2 if k == kind else 1 for k in CLASSES})
    roots = " ".join("wd:" + x for x, flags in ROOTS.items() if flags)
    for row in source_rows(selected.get("object", []),
            "?item wdt:P279+ ?root . VALUES ?root { " + roots + " }", "?item ?root"):
        ident, root = qid_of(row["?item"]), qid_of(row["?root"])
        if root in ROOTS:
            evidence[ident].append(["P279+", root])
            # Overlapping object functions are allowed. Positive only.
            for key in ROOTS[root]:
                if key in pos:
                    fixes[ident][key] = 2

    report = {"source": "QLever public Wikidata P31/P570/P27/P171/P279",
              "retrieved_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
              "scope": "targeted high-popularity subset of five shards, not full factual validation",
              "selected": selected, "source_evidence": evidence,
              "proposed_changes": [], "shards": {}}
    for name, (blob, rows, bit) in data.items():
        before_hash = digest(blob)
        for ident, _, off in rows:
            if ident not in fixes:
                continue
            # Guard against shared QIDs across gameplay categories.
            category = ("character" if bit(off,"real") == 2 else
                        "animal" if bit(off,"animal") == 2 and bit(off,"fictional") != 2 else
                        "object" if bit(off,"object") == 2 else None)
            if ident not in selected.get(category, []):
                continue
            for key, new in fixes[ident].items():
                if category == "character" and key not in ("alive","dead"):
                    continue
                if category == "animal" and key not in CLASSES:
                    continue
                if category == "object" and key not in {k for v in ROOTS.values() for k in v}:
                    continue
                old = bit(off, key)
                if old == new:
                    continue
                i = pos[key]
                shift = (i % 4) * 2
                p = off + i // 4
                blob[p] = (blob[p] & ~(3 << shift)) | (new << shift)
                report["proposed_changes"].append([name, ident, key, old, new])
        if digest(blob) != before_hash:
            dest = args.output / "patched" / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(blob)
            report["shards"][name] = {"before_sha256": before_hash, "after_sha256": digest(blob)}
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "evidence.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print("SOURCE_REPAIR", json.dumps({"selected": {k: len(v) for k,v in selected.items()},
          "matched_evidence_ids": len(evidence), "proposed_changes": len(report["proposed_changes"]),
          "shards": list(report["shards"]), "complete_source_validation": False}))

if __name__ == "__main__":
    main()
