#!/usr/bin/env python3
"""List duplicate ids whose copies disagree, and entities with several kinds.

  python knowledge/ext/dup_conflicts.py --kb kb --out knowledge/ext/reports/duplicates.json

Read only. For each conflicting id it prints which shard holds which copy and
the exact yes/no facts that differ, so the curated copy (curated-extra.bin) can
be confirmed as the intended winner before the next pack.py run.
Entities that are both fictional and animal (e.g. Pikachu) are reported as
'dual_kind': pack.py creates them deliberately, they are not errors.
"""
import argparse, json
from pathlib import Path
import ext_lib as L

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--kb", default="kb"); ap.add_argument("--out")
    a = ap.parse_args(); kb = Path(a.kb)
    qs = json.loads((kb / "manifest.json").read_text(encoding="utf-8"))["questions"]
    names = [q["id"] for q in qs]
    copies, dual = {}, []
    for p in sorted(kb.rglob("*.bin")):
        if "ext" in p.parts: continue
        for r in L.iter_main_shard(p):
            facts = {names[i]: L.get_bit(r["attrs"], i) for i in range(len(names)) if L.get_bit(r["attrs"], i)}
            copies.setdefault(r["id"], []).append((str(p.relative_to(kb)), r["flags"], facts, r["en"]))
            if facts.get("fictional") == 2 and facts.get("animal") == 2 and r["id"] not in [d["id"] for d in dual]:
                dual.append({"id": r["id"], "name": r["en"]})
    conflicts = []
    for eid, cs in copies.items():
        if len(cs) < 2: continue
        base = cs[0]
        for other in cs[1:]:
            if base[1] != other[1] or base[2] != other[2]:
                keys = sorted(set(base[2]) | set(other[2]))
                diff = {k: [base[2].get(k, 0), other[2].get(k, 0)] for k in keys if base[2].get(k, 0) != other[2].get(k, 0)}
                conflicts.append({"id": eid, "name": base[3], "shards": [base[0], other[0]],
                                  "flags": [base[1], other[1]], "differs_in_[first,second]_0unk_1no_2yes": diff})
    rep = {"duplicate_conflicts": conflicts, "dual_kind": dual,
           "note": "curated-extra.bin should win on conflicts; dual_kind (fictional animal) is intentional"}
    for c in conflicts: print(c["id"], c["name"], c["shards"], c["differs_in_[first,second]_0unk_1no_2yes"])
    print(f"{len(conflicts)} conflicting duplicates, {len(dual)} dual-kind (intentional) entities")
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding="utf-8")

if __name__ == "__main__": main()
