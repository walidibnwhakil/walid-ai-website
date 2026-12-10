#!/usr/bin/env python3
"""Build the extension layer (kb/ext/*) without touching any legacy shard.

  python knowledge/ext/build_ext.py --kb kb --cache knowledge/ext/cache \
      --resolved knowledge/ext/cache/resolved.json [--fix-conflicts] [--offline]

Writes:
  kb/ext/animals-x.bin, objects-x.bin, people-x.bin   RXEX answers (Yes/No only; absent = Unknown)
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

import curated as C
import ext_lib as L
import rules_def as R
import wd_fetch as W

KIND_QIDS = ("real", "fictional", "animal", "object")
CURATED_POP = 1500
ALT_POP = 100
POP = {}   # entity id -> popularity (filled by scope_entities; used to pick one entity per curated name)


def scope_entities(kb_dir, person_limit=0):
    """{scope: {id: packed attrs}} using the legacy shards (read only).

    People: only the `person_limit` most popular real people (0 = none), since
    the packed data holds millions and each one costs Wikidata queries."""
    manifest = json.loads((kb_dir / "manifest.json").read_text(encoding="utf-8"))
    qindex = {q["id"]: i for i, q in enumerate(manifest["questions"])}
    out = {"animal": {}, "object": {}}
    people = {}
    fiction = {}
    for path in sorted(kb_dir.rglob("*.bin")):
        if "ext" in path.parts:
            continue
        for rec in L.iter_main_shard(path):
            def bit(name):
                qi = qindex.get(name)
                return L.get_bit(rec["attrs"], qi) if qi is not None else 0
            if bit("real") == L.YES:
                if person_limit and bit("fictional") != L.YES and rec["id"] not in people:
                    people[rec["id"]] = (rec["pop"], rec["attrs"], rec["en"])
                continue
            if bit("fictional") == L.YES:
                if person_limit and rec["id"] not in fiction:
                    fiction[rec["id"]] = (rec["attrs"], rec["en"])
                    POP[rec["id"]] = rec["pop"]
                continue
            if bit("animal") == L.YES:
                out["animal"][rec["id"]] = (rec["attrs"], rec["en"])
                POP[rec["id"]] = rec["pop"]
            elif bit("object") == L.YES:
                out["object"][rec["id"]] = (rec["attrs"], rec["en"])
                POP[rec["id"]] = rec["pop"]
    # The game's own generic things (c-fridge, c-ceiling-fan ...) live in hypothesis-facts.js, not in a shard:
    # give them rows too, so the hand-written answers reach them.
    import re
    overlay = Path(__file__).resolve().parents[2] / "hypothesis-facts.js"
    if overlay.exists():
        blank = bytes((len(qindex) + 3) // 4)
        for eid, name in re.findall(r'id:\s*"(c-[a-z0-9-]+)",\s*en:\s*"([^"]+)"', overlay.read_text(encoding="utf-8")):
            if eid not in out["object"] and eid not in out["animal"]:
                out["object"][eid] = (blank, name)
                POP[eid] = 100
    if person_limit:
        top = sorted(people.items(), key=lambda kv: -kv[1][0])[:person_limit]
        out["person"] = {i: (attrs, name) for i, (_, attrs, name) in top}
        out["person"].update(fiction)   # hand-written fiction answers need their rows
    return out, qindex


def build_scope(scope, entities, qindex, records, resolved, out_dir, report_dir, fix_conflicts):
    spec = R.SCOPES[scope]
    questions = spec["questions"]
    overrides = spec["overrides"]
    depth = resolved["depth"]
    qids = [q["id"] for q in questions] + [o["id"] for o in overrides]
    rows, conflicts, filled, empty = [], [], 0, 0
    curated_items, curated_warn, curated_hit, curated_conflicts = {}, [], 0, []
    defaulted = {}
    alt_names = set()   # other names of a hand-written thing: usable, but not what people think of first
    popular = {}   # hand-written entities are the ones players actually think of: weight them like it
    if scope == "person":
        for fname, codes in (("characters.txt", R.fiction_codes()), ("footballers.txt", R.football_codes()), ("cricketers.txt", R.cricket_codes())):
            path = Path(__file__).resolve().parent / "curated" / fname
            if path.exists():
                items, warn = C.parse(path, codes)
                curated_items.update(items)
                curated_warn += warn
    if scope in ("object", "animal"):
        path = Path(__file__).resolve().parent / "curated" / ("objects.txt" if scope == "object" else "animals.txt")
        codes = R.curated_codes() if scope == "object" else R.curated_animal_codes()
        if path.exists():
            curated_items, curated_warn = C.parse(path, codes)
            if scope == "object":
                defaulted = C.with_object_defaults(curated_items)
            else:
                C.with_animal_defaults(curated_items)
            alt_names = C.apply_synonyms(curated_items, C.load_synonyms(path.with_name(f"synonyms-{scope}.txt")), defaulted)
    ext_ids = {q["id"] for q in questions}
    override_ids = {o["id"] for o in overrides}
    # One name can belong to several entities (a tool and a cocktail are both "screwdriver"):
    # curated answers go only to the most popular entity of that name.
    best = {}
    for eid, (_, name) in entities.items():
        k = name.strip().lower()
        if k in curated_items and (k not in best or POP.get(eid, 0) > POP.get(best[k], 0)):
            best[k] = eid
    EMPTY = {"tokens": set(), "props": {}}
    for eid, (attrs, name) in entities.items():
        rec = records.get(eid)
        key = name.strip().lower()
        mine = curated_items.get(key) if (best.get(key) == eid or eid.startswith("c-")) else None   # c-* = the game's own generic entities
        if rec is None and not mine:
            continue
        row = L.derive_row(questions, rec, depth) if rec is not None else {}
        rec = rec or EMPTY
        if mine:
            curated_hit += 1
            popular[eid] = ALT_POP if key in alt_names else CURATED_POP
            for q, value in mine.items():
                if q in ext_ids:
                    if q in row and row[q] != value:
                        curated_conflicts.append((eid, name, q, "yes" if row[q] == 2 else "no", "yes" if value == 2 else "no", "curated vs wikidata: kept wikidata"))
                    else:
                        row[q] = value
                elif q in qindex:
                    packed = L.get_bit(attrs, qindex[q])
                    if packed == 0:
                        row[q] = value
                        filled += 1
                    elif packed != value:
                        # A default "No" never beats packed data; a line written by hand does.
                        by_hand = q not in defaulted.get(key, ())
                        if by_hand and q in override_ids:
                            row[q] = value
                        curated_conflicts.append((eid, name, q, "yes" if packed == 2 else "no", "yes" if value == 2 else "no",
                                                  "curated (hand-written) wins" if by_hand and q in override_ids else "kept packed"))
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
    if curated_items:
        with (report_dir / f"{scope}-curated-conflicts.csv").open("w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow(["id", "name", "question", "existing", "curated", "decision"])
            w.writerows(curated_conflicts)
        (report_dir / f"{scope}-curated-warnings.txt").write_text("\n".join(curated_warn), encoding="utf-8")
        print(f"curated: {len(curated_items)} items, {curated_hit} entities matched, {len(curated_conflicts)} disagreements", file=sys.stderr)
    return {"curated_entities": curated_hit, "questions": qids, "records": count, "entities": len(entities), "filled_unknown": filled,
            "conflicts": len(conflicts), "conflicts_applied": bool(fix_conflicts), "no_evidence": empty,
            "popular": popular, "shard": spec["shard"], "bytes": (out_dir / spec["shard"]).stat().st_size,
            "crc": L.schema_crc(qids)}


def finalize(out_dir, infos):
    """Write questions-x.json + index.json for the scopes just built, and
    advertise them in kb/manifest.json with one additive key ("ext"). The game
    only touches kb/ext when that key exists, so an un-built or removed
    extension costs zero extra requests. NOTE: pack.py rewrites the manifest;
    re-run build_ext.py (or add the key to pack.py) after any repack."""
    # Scopes not rebuilt in this run (e.g. --scopes person) keep their entry.
    previous = {}
    if (out_dir / "index.json").exists():
        previous = json.loads((out_dir / "index.json").read_text(encoding="utf-8")).get("scopes", {})
    infos = {**{k: v for k, v in previous.items() if k in R.SCOPES and (out_dir / v["shard"]).exists()}, **infos}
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
    ap.add_argument("--scopes", default="animal,object,person", help="comma separated scopes to build")
    ap.add_argument("--person-limit", type=int, default=60000,
                    help="most popular real people to cover (each costs Wikidata queries)")
    ap.add_argument("--fix-conflicts", action="store_true",
                    help="also overwrite packed class flags that taxonomy contradicts (default: only fill Unknown)")
    ap.add_argument("--offline", action="store_true",
                    help="no Wikidata: build only from the hand-written curated files")
    args = ap.parse_args(argv)

    R.validate()
    kb = Path(args.kb)
    resolved = {"depth": {}} if args.offline else json.loads(Path(args.resolved).read_text(encoding="utf-8"))
    wanted = [x for x in args.scopes.split(",") if x]
    entities, qindex = scope_entities(kb, args.person_limit if "person" in wanted else 0)
    entities = {k: v for k, v in entities.items() if k in wanted}
    sp = W.Sparql()
    out_dir = kb / "ext"
    infos = {}
    for scope, ents in entities.items():
        ids = [i for i in ents if i.startswith("Q")]
        records = {} if args.offline else W.fetch_records(sp, scope, ids, resolved, args.cache)
        infos[scope] = build_scope(scope, ents, qindex, records, resolved, out_dir, Path(args.reports), args.fix_conflicts)
        i = infos[scope]
        print(f"{scope}: {i['records']}/{i['entities']} entities with new facts; "
              f"{i['conflicts']} class conflicts; {i['no_evidence']} without evidence", file=sys.stderr)
    finalize(out_dir, infos)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
