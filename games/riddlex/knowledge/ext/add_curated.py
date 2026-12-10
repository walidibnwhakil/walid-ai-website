"""Add the hand-written fictional-character rows (curated/characters.txt) to the existing person shard
WITHOUT any Wikidata access: rebuilds kb/ext/people-x.bin from its own rows plus the new fiction rows.

  python3 knowledge/ext/add_fiction.py --kb kb
"""
import argparse
import json
from pathlib import Path

import build_ext as B
import curated as C
import ext_lib as L
import rules_def as R


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kb", default="kb")
    args = ap.parse_args()
    kb = Path(args.kb)
    out_dir = kb / "ext"
    index = json.loads((out_dir / "index.json").read_text(encoding="utf-8"))
    info = index["scopes"]["person"]
    old_qids = info["questions"]
    _, _, old_rows = L.read_ext(out_dir / "people-x.bin")
    spec = R.SCOPES["person"]
    qids = [q["id"] for q in spec["questions"]] + [o["id"] for o in spec["overrides"]]
    fiction_ids = {q["id"] for q in spec["questions"] if q.get("curated")}
    entities, qindex = B.scope_entities(kb, person_limit=30000)
    curated, warn = {}, []
    for fname, codes in (("characters.txt", R.fiction_codes()), ("footballers.txt", R.football_codes()), ("cricketers.txt", R.cricket_codes())):
        items, w = C.parse(Path(__file__).resolve().parent / "curated" / fname, codes)
        curated.update(items)
        warn += w
    rows = {}
    for eid, attrs in old_rows.items():
        row = {}
        for slot, q in enumerate(old_qids):
            v = L.get_bit(attrs, slot)
            if v and q in qids:
                row[q] = v
        rows[eid] = row
    best = {}
    for eid, (_, name) in entities["person"].items():
        k = name.strip().lower()
        if k in curated:
            if k not in best or (eid.startswith("c-"), B.POP.get(eid, 0)) > (best[k].startswith("c-"), B.POP.get(best[k], 0)):
                best[k] = eid
    popular = dict(info.get("popular", {}))
    hit = 0
    by_id = Path(__file__).resolve().parent / "curated" / "by_id.txt"
    id_hit = 0
    for raw in by_id.read_text(encoding="utf-8").splitlines() if by_id.exists() else []:
        if not raw.strip() or raw.startswith("#"):
            continue
        eid, _, body = raw.partition("|")
        eid = eid.strip()
        if eid not in entities["person"]:
            warn.append(f"by_id: unknown id {eid}")
            continue
        for tok in body.split():
            if tok[1:] in qids:
                rows.setdefault(eid, {})[tok[1:]] = L.YES if tok[0] == "+" else L.NO
            else:
                warn.append(f"by_id: {eid} unknown question {tok}")
        id_hit += 1
    # A person confirmed in one sport is NOT in the other (combat sports may overlap).
    sports = ["xc_tennis", "xc_basketball", "xc_boxer", "xc_wrestler", "xc_mma", "xc_racing", "xc_swimmer", "xc_track", "xc_chess"]
    combat = {"xc_boxer", "xc_wrestler", "xc_mma"}
    for eid, row in rows.items():
        yes_s = {x for x in sports if row.get(x) == L.YES}
        if not yes_s:
            continue
        for x in sports:
            if x in yes_s or x not in qids or row.get(x):
                continue
            if x in combat and yes_s & combat:
                continue
            row[x] = L.NO
    for k, eid in best.items():
        attrs, name = entities["person"][eid]
        row = rows.setdefault(eid, {})
        for q, value in curated[k].items():
            if q in qids:
                row[q] = value
            elif q in qindex and L.get_bit(attrs, qindex[q]) == 0:
                row[q] = value
        popular[eid] = B.CURATED_POP
        hit += 1
    count = L.write_ext(out_dir / spec["shard"], qids, rows.items())
    new_info = dict(info, questions=qids, records=count, entities=len(rows), popular=popular, curated_entities=hit,
                    bytes=(out_dir / spec["shard"]).stat().st_size, crc=L.schema_crc(qids))
    B.finalize(out_dir, {"person": new_info})
    print(f"by-id classified: {id_hit}; fiction rows added: {hit} of {len(curated)} written characters; shard now {count} records")
    for w in warn[:10]:
        print("warning:", w)


if __name__ == "__main__":
    main()
