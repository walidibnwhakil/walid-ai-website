#!/usr/bin/env python3
"""Write games/riddlex/owner-object-truth.json: what an ordinary player knows about each
hand-written object, so the browser QA personas can answer the plain everyday questions
(keyed by lower-case object name -> {question id: "yes"|"no"})."""
import json
from pathlib import Path

import curated as C
import rules_def as R

root = Path(__file__).resolve().parent
path = root / "curated" / "objects.txt"
items, _ = C.parse(path, R.curated_codes())
defaulted = C.with_object_defaults(items)
C.apply_synonyms(items, C.load_synonyms(path.with_name("synonyms-object.txt")), defaulted)
out = {name: {q: ("yes" if v == 2 else "no") for q, v in sorted(a.items()) if v in (1, 2)} for name, a in sorted(items.items())}
target = root.parent.parent / "owner-object-truth.json"
target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(out), "objects ->", target)
