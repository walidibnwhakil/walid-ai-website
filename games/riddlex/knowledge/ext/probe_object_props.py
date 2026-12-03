#!/usr/bin/env python3
"""Read-only probe: how many Riddlex objects/animals have each useful Wikidata property?

  python knowledge/ext/probe_object_props.py --kb kb --scope object --sample 3000

Samples entity ids from the legacy shards and counts, per property, how many have at
least one value (QLever, public). Writes a small JSON report; changes nothing.
"""
from __future__ import annotations
import argparse, json, random, sys
from pathlib import Path
import build_ext as B
import wd_fetch as W

PROPS = {
    "P186 made from material": "P186", "P2067 mass": "P2067", "P2048 height": "P2048", "P2043 length": "P2043",
    "P2049 width": "P2049", "P366 has use": "P366", "P2670 has part": "P527", "P1535 used by": "P1535",
    "P31 instance of": "P31", "P279 subclass of": "P279", "P1056 produced": "P1056", "P495 country of origin": "P495",
    "P462 colour": "P462", "P1552 has quality": "P1552", "P1343 described by": "P1343", "P18 image": "P18",
    "P2283 uses": "P2283", "P176 manufacturer": "P176", "P137 operator": "P137", "P1029 crew/inventor": "P61",
    "P9714 taxon range": "P9714", "P183 endemic to": "P183", "P2020 avg lifespan": "P2250", "P2386 diameter": "P2386",
    "P1082 population": "P1082", "P2044 elevation": "P2044",
}

def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--kb", default="kb"); ap.add_argument("--scope", default="object")
    ap.add_argument("--sample", type=int, default=3000); ap.add_argument("--out")
    a = ap.parse_args(argv)
    ents, _ = B.scope_entities(Path(a.kb))
    ids = sorted(i for i in ents[a.scope] if i.startswith("Q"))
    random.Random(7).shuffle(ids)
    ids = ids[:a.sample]
    sp = W.Sparql()
    counts = {k: 0 for k in PROPS}
    for start in range(0, len(ids), 250):
        chunk = ids[start:start + 250]
        for label, p in PROPS.items():
            rows = sp.run("# riddlex:probe\nSELECT (COUNT(DISTINCT ?e) AS ?n) WHERE { VALUES ?e { %s } ?e wdt:%s ?v . }" % (W.values("wd:", chunk), p))
            counts[label] += int(float(rows[0]["n"]["value"])) if rows else 0
        print(f"probed {min(start + 250, len(ids))}/{len(ids)}", file=sys.stderr)
    report = {"scope": a.scope, "sample": len(ids), "pct_with_property": {k: round(100 * v / len(ids), 1) for k, v in sorted(counts.items(), key=lambda kv: -kv[1])}}
    print(json.dumps(report, indent=1))
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True); Path(a.out).write_text(json.dumps(report, indent=1))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
