#!/usr/bin/env python3
"""Build the extension layer (kb/ext/*) without touching any legacy shard.

  python knowledge/ext/build_ext.py --kb kb --cache knowledge/ext/cache \
      --resolved knowledge/ext/cache/resolved.json [--fix-conflicts] [--offline]

Writes:
  kb/ext/animals-x.bin, kb/ext/objects-x.bin   RXEX answers (Yes/No only; absent = Unknown)
  kb/ext/questions-x.json                      question list the shards are keyed to
  kb/ext/index.json                            scopes, counts, crc, sizes
  knowledge/ext/reports/*.csv                  classification conflicts, empty entities
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import date
from pathlib import Path

import ext_lib as L
import rules_def as R
import wd_fetch as W

KIND_QIDS = ("real", "fictional", "animal", "object")


def scope_entities(kb_dir):
    """{scope: {id: packed attrs}} using the legacy shards (read only)."""
    manifest = json.loads((kb_dir / "manifest.json").read_text(encoding="utf-8"))
    qindex = {q["id"]: i for i, q in enumerate(manifest["questions"])}
    out = {"animal": {}, "object": {}}
    for path in sorted(kb_dir.rglob("*.bin")):
        if "ext" in path.parts:
            continue
        for rec in L.iter_main_shard(path):
            def bit(name):
                qi = qindex.get(name)
                return L.get_bit(rec["attrs"], qi) if qi is not None else 0
            if bit("real") == L.YES or bit("fictional") == L.YES:
                continue
            if bit("animal") == L.YES:
                out["animal"][rec["id"]] = (rec["attrs"], rec["en"])
            elif bit("object") == L.YES:
                out["object"][rec["id"]] = (rec["attrs"], rec["en"])
    return out, qindex


def build_scope(scope, entities, qindex, records, resolved, out_dir, report_dir, fix_conflicts):
    spec = R.SCOPES[scope]
    questions = spec["questions"]
    overrides = spec["overrides"]
    depth = resolved["depth"]
    qids = [q["id"] for q in questions] + [o["id"] for o in overrides]
    rows, conflicts, filled, empty = [], [], 0, 0
    for eid, (attrs, name) in entities.items():
        rec = records.get(eid)
        if rec is None:
            continue
        row = L.derive_row(questions, rec, depth)
        for o in overrides:
            value = L.decide(o, rec, depth)
            if not value:
                continue
            packed = L.get_bit(attrs, qindex[o["id"]]) if o["id"] in qindex else 0
            if packed == 0:
                row[o["id"]] = value
                filled += 1
            elif packed != value:
                conflicts.append((eid, name, o["id"], "yes" if packed == 2 else "no", "yes" if value == 2 else "no",
                                  ",".join(sorted(rec["tokens"]))))
                if fix_conflicts:
                    row[o["id"]] = value
        if not row:
            empty += 1
        rows.append((eid, row))
    out_dir.mkdir(parents=True, exist_ok=True)
    count = L.write_ext(out_dir / spec["shard"], qids, rows)
    report_dir.mkdir(parents=True, exist_ok=True)
    with (report_dir / f"{scope}-conflicts.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "name", "question", "packed", "taxonomy", "clades"])
        w.writerows(conflicts)
    return {"questions": qids, "records": count, "entities": len(entities), "filled_unknown": filled,
            "conflicts": len(conflicts), "conflicts_applied": bool(fix_conflicts), "no_evidence": empty,
            "shard": spec["shard"], "bytes": (out_dir / spec["shard"]).stat().st_size,
            "crc": L.schema_crc(qids)}


def finalize(out_dir, infos):
    """Write questions-x.json + index.json for the scopes just built, and
    advertise them in kb/manifest.json with one additive key ("ext"). The game
    only touches kb/ext when that key exists, so an un-built or removed
    extension costs zero extra requests. NOTE: pack.py rewrites the manifest;
    re-run build_ext.py (or add the key to pack.py) after any repack."""
    index = {"version": 1, "built": date.today().isoformat(), "scopes": infos,
             "questions": {s: i["questions"] for s, i in infos.items()}}
    all_questions = []
    for scope in infos:
        spec = R.SCOPES[scope]
        for q in spec["questions"]:
            all_questions.append({k: v for k, v in q.items() if k in ("id", "group", "en", "bn", "parent")})
        for o in spec["overrides"]:
            all_questions.append({"id": o["id"], "group": scope, "override": True, "scope": scope})
    (out_dir / "questions-x.json").write_text(json.dumps(
        {"version": 1, "questions": all_questions}, ensure_ascii=False, indent=1), encoding="utf-8")
    (out_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    manifest_path = out_dir.parent / "manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["ext"] = "ext/index.json"
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--kb", default="kb")
    ap.add_argument("--cache", default="knowledge/ext/cache")
    ap.add_argument("--resolved", default="knowledge/ext/cache/resolved.json")
    ap.add_argument("--reports", default="knowledge/ext/reports")
    ap.add_argument("--fix-conflicts", action="store_true",
                    help="also overwrite packed class flags that taxonomy contradicts (default: only fill Unknown)")
    args = ap.parse_args(argv)

    R.validate()
    kb = Path(args.kb)
    resolved = json.loads(Path(args.resolved).read_text(encoding="utf-8"))
    entities, qindex = scope_entities(kb)
    sp = W.Sparql()
    out_dir = kb / "ext"
    infos = {}
    for scope, ents in entities.items():
        ids = [i for i in ents if i.startswith("Q")]
        records = W.fetch_records(sp, scope, ids, resolved, args.cache)
        infos[scope] = build_scope(scope, ents, qindex, records, resolved, out_dir, Path(args.reports), args.fix_conflicts)
        i = infos[scope]
        print(f"{scope}: {i['records']}/{i['entities']} entities with new facts; "
              f"{i['conflicts']} class conflicts; {i['no_evidence']} without evidence", file=sys.stderr)
    finalize(out_dir, infos)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
