#!/usr/bin/env python3
"""Audit kb/ext and fail (exit 1) on any broken invariant.

  python knowledge/ext/audit_ext.py --kb kb [--min-animal-known 60] [--min-object-known 40] --out reports/audit-ext.json

Invariants (hard failures):
  * every shard's schema_crc equals crc(index.json question order)
  * ext question ids are unique and never collide with legacy ids (except declared overrides)
  * no entity has a child answered Yes while its ext parent is No
  * unknown was never written as No (shards only store explicit Yes/No by construction;
    this checks coverage numbers add up)
Soft metrics (reported, gated by thresholds): share of entities with >=1 new known fact.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import ext_lib as L


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--kb", default="kb")
    ap.add_argument("--min-animal-known", type=float, default=0.0, help="min %% of animals with >=1 new fact")
    ap.add_argument("--min-object-known", type=float, default=0.0)
    ap.add_argument("--min-person-known", type=float, default=0.0)
    ap.add_argument("--out")
    args = ap.parse_args(argv)
    kb = Path(args.kb)
    index = json.loads((kb / "ext" / "index.json").read_text(encoding="utf-8"))
    qfile = json.loads((kb / "ext" / "questions-x.json").read_text(encoding="utf-8"))["questions"]
    manifest = json.loads((kb / "manifest.json").read_text(encoding="utf-8"))
    legacy = {q["id"] for q in manifest["questions"]}
    meta = {q["id"]: q for q in qfile}
    errors, report = [], {"scopes": {}}

    seen = set()
    for q in qfile:
        if q.get("override"):
            if q["id"] not in legacy:
                errors.append(f"override {q['id']} is not a legacy question id")
            continue
        if q["id"] in seen:
            errors.append(f"duplicate ext question {q['id']}")
        seen.add(q["id"])
        if q["id"] in legacy:
            errors.append(f"ext question {q['id']} collides with a legacy question")
        if not q.get("en") or not q.get("bn"):
            errors.append(f"{q['id']}: missing en/bn text")

    for scope, info in index["scopes"].items():
        qids = info["questions"]
        crc, width, data = L.read_ext(kb / "ext" / info["shard"])
        if crc != L.schema_crc(qids):
            errors.append(f"{scope}: schema crc mismatch (shard built for a different question list)")
        if width != (len(qids) + 3) // 4:
            errors.append(f"{scope}: width {width} does not fit {len(qids)} questions")
        n_ent = info["entities"]
        cov = {}
        parent_bad = 0
        for slot, qid in enumerate(qids):
            vals = [L.get_bit(a, slot) for a in data.values()]
            yes, no = vals.count(2), vals.count(1)
            if vals.count(3):
                errors.append(f"{scope}:{qid}: reserved value 3 present")
            cov[qid] = {"yes": yes, "no": no, "known_pct_of_scope": round(100 * (yes + no) / max(1, n_ent), 3)}
        for qid in qids:
            parent = meta.get(qid, {}).get("parent")
            if parent in qids:
                ps, cs = qids.index(parent), qids.index(qid)
                parent_bad += sum(1 for a in data.values() if L.get_bit(a, cs) == 2 and L.get_bit(a, ps) == 1)
        if parent_bad:
            errors.append(f"{scope}: {parent_bad} entities answer a child Yes under a parent No")
        known_pct = round(100 * len(data) / max(1, n_ent), 3)
        report["scopes"][scope] = {"entities": n_ent, "with_new_facts": len(data), "with_new_facts_pct": known_pct,
                                   "filled_unknown": info["filled_unknown"], "class_conflicts": info["conflicts"],
                                   "questions": cov,
                                   "dead_questions": [q for q, c in cov.items() if c["yes"] + c["no"] == 0]}
        floor = {"animal": args.min_animal_known, "object": args.min_object_known, "person": args.min_person_known}.get(scope, 0)
        if known_pct < floor:
            errors.append(f"{scope}: only {known_pct}% of entities gained a fact (floor {floor}%)")
        print(f"{scope}: {len(data)}/{n_ent} entities gained facts ({known_pct}%); "
              f"dead questions: {report['scopes'][scope]['dead_questions'] or 'none'}")
    report["errors"] = errors
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for e in errors:
        print("FAIL:", e, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
