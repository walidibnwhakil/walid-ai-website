#!/usr/bin/env python3
"""Add the plain, everyday animals/objects the Wikidata-derived shards lack.

Players think of "pig", "owl", "spoon", not of Wikidata's taxon/artifact items.
Every name in curated/animals.txt and curated/objects.txt that matches no existing
animal/object entity (by English name) becomes a small new entity in
kb/animals-common.bin / kb/objects-common.bin, registered in the manifest.
Run this BEFORE build_ext.py (which then adds the ext answers to these entities).
"""
import argparse, json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# knowledge/pack.py imports knowledge/curated.py while this folder has its own curated.py:
# import pack first, then drop that module so the ext one is used by everything else.
sys.path.insert(0, str(HERE.parent))
import pack as P
sys.modules.pop("curated", None)
sys.path.remove(str(HERE.parent)); sys.path.insert(0, str(HERE))
import curated as C
import rules_def as R
import build_ext as B

POP_COMMON = 1500
BN_FALLBACK = {"whiskey": "হুইস্কি", "beetroot": "বিট", "cauliflower": "ফুলকপি", "spinach": "পালং শাক",
               "lettuce": "লেটুস পাতা", "radish": "মুলা", "pizza": "পিজ্জা", "sofa": "সোফা", "paper": "কাগজ",
               "camera": "ক্যামেরা", "radio": "রেডিও", "torch": "টর্চলাইট"}


def build(kb_dir):
    manifest = json.loads((kb_dir / "manifest.json").read_text(encoding="utf-8"))
    questions = manifest["questions"]
    # The legacy shards store fewer questions than the manifest lists; new shards must use the same width.
    import struct
    width = struct.unpack_from("<HHI", (kb_dir / "animals.bin").read_bytes()[:12], 4)[1]
    qindex = {q["id"]: i for i, q in enumerate(questions) if i < width * 4}
    for old in ("animals-common.bin", "objects-common.bin"):
        if (kb_dir / old).exists():
            (kb_dir / old).unlink()
    manifest["shards"] = [s for s in manifest["shards"] if not s.endswith("-common.bin")]
    for g in manifest["groups"].values():
        g[:] = [s for s in g if not s.endswith("-common.bin")]
    entities, _ = B.scope_entities(kb_dir)
    report = {}
    for scope, fname, shard in (("animal", "animals.txt", "animals-common.bin"), ("object", "objects.txt", "objects-common.bin")):
        codes = R.curated_animal_codes() if scope == "animal" else R.curated_codes()
        items, bn, warn = C.parse_full(HERE / "curated" / fname, codes)
        if scope == "object":
            C.with_object_defaults(items)
        else:
            C.with_animal_defaults(items)
        have = {name.strip().lower() for _, name in entities[scope].values()}
        # names of the other scope are not a reason to skip (a "bat" animal vs a cricket bat)
        rows = []
        for key, answers in items.items():
            if key in have:
                continue
            yes = [q for q, v in answers.items() if v == 2 and q in qindex]
            no = [q for q, v in answers.items() if v == 1 and q in qindex]
            yes.append(scope)
            rec = {"id": "c-" + key.replace(" ", "-"), "en": key.title(), "bn": bn.get(key) or BN_FALLBACK.get(key, ""),
                   "pop": POP_COMMON, "yes": yes, "no": no}
            rows.append(P.close_world(rec))
        if rows:
            P.write_shard(kb_dir / shard, rows, qindex, width)
            manifest["shards"].append(shard)
            manifest["groups"][scope].append(shard)
        report[scope] = len(rows)
    manifest["commonAdded"] = report   # counts/total keep describing the Wikidata-derived shards
    (kb_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    return report


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--kb", default=str(HERE.parent.parent / "kb"))
    print(build(Path(ap.parse_args().kb)))
